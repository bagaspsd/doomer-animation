// The set: one concrete bunker command room (YOURS pile: the user's idea, "a moody 3D command room", and their
// character-sheet picture: olive concrete, a wooden map table, a brass desk lamp, a pendant lamp, a green radar scope,
// consoles with dials and lamps, posters on the wall). Units are metres, y is up. The camera is mostly at +z looking
// towards -z (the back wall); the room is closed on all four sides so the camera can look back too.
// Built once; the film changes the map (two histories), the date sign, the radar sweep, the phone's handset and the
// alert light per frame through the handles returned.
import * as THREE from 'three';
import { boxUVs, canvasTexture, paint, planeUVs } from '../../engine/paint';
import { rng } from '../../engine/util';
import { buildAlertLamp, buildConsole, buildDressing, buildFlightDetail, buildPendant, buildRig, buildShell, buildTable, makeMats } from './roomset';
import { buildTank, buildDacha, buildPhone, buildRadar, buildDeskLamp, buildFlagBoard, buildPencil } from './props';
import { createMapPainter, FLAG_COLORS, MapKind, MAP_ASPECT, project } from './mapart';

const R = rng(77);
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

// ---------------------------------------------------------------- the spots the shots use
export const ROOM = { w: 8.4, d: 12, h: 3.5, z0: -6, z1: 6 };
export const TABLE = { x: 0, z: -1.5, top: 0.92, w: 4.3, d: 1.7 };
/** where the three officers stand: behind the table, the colonel in the middle */
export const SPOT = {
  left: V(-1.5, 0, -2.75),
  colonel: V(0, 0, -2.75),
  right: V(1.5, 0, -2.75),
  phone: V(-1.9, TABLE.top, -1.42),
  radar: V(2.45, TABLE.top, -3.3),
  deskLamp: V(-2.35, TABLE.top, -3.2),
  mapC: V(0, TABLE.top, TABLE.z + 0.05),
  wallMap: V(0, 2.1, -5.9),
  sign: V(0, 3.22, -5.94),
  pendant: V(0.2, 3.0, -1.5),
};
export const SUN_DIR = V(0.3, 0.8, 0.5).normalize(); // unused by the bunker (no daylight); kept for the looks' types
export const MOON_DIR = V(0.35, 0.55, -0.76).normalize();
export const MOON_SKY = V(-0.285, 0.31, -0.905).normalize();

export type { MapKind };

/** The table's map sheet: MAP_W wide, MAP_H deep, centred on the table. Lambert conic from mapart.ts (north is -z). */
export const MAP_W = 3.1;
export const MAP_H = MAP_W / MAP_ASPECT;
/** The wall map's sheet (same art, same aspect). */
export const WALL_MAP_W = 3.6;
export const WALL_MAP_H = WALL_MAP_W / MAP_ASPECT;
/** Where a longitude/latitude lands on the table's map sheet (x right, z towards the camera: north is -z). */
export function mapPos(lon: number, lat: number, y = 0) {
  const [u, v] = project(lon, lat);
  return V(TABLE.x + (u - 0.5) * MAP_W, TABLE.top + 0.012 + y, TABLE.z + 0.02 + (v - 0.5) * MAP_H);
}

function mesh(g: THREE.BufferGeometry, m: THREE.Material | THREE.Material[], parent: THREE.Object3D, x = 0, y = 0, z = 0, shadow = true) {
  const o = new THREE.Mesh(g, m);
  o.position.set(x, y, z);
  o.castShadow = shadow;
  o.receiveShadow = true;
  parent.add(o);
  return o;
}
function box(w: number, h: number, d: number, m: THREE.Material | THREE.Material[], parent: THREE.Object3D, x: number, y: number, z: number, shadow = true) {
  const g = new THREE.BoxGeometry(w, h, d);
  boxUVs(g, w, h, d, R);
  return mesh(g, m, parent, x, y, z, shadow);
}
function plane(w: number, h: number, m: THREE.Material, parent: THREE.Object3D, x: number, y: number, z: number, rx = 0, ry = 0, uv = false) {
  const g = new THREE.PlaneGeometry(w, h);
  if (uv) planeUVs(g, w, h);
  const o = new THREE.Mesh(g, m);
  o.position.set(x, y, z);
  o.rotation.set(rx, ry, 0);
  o.receiveShadow = true;
  parent.add(o);
  return o;
}

export interface World {
  pendant: THREE.PointLight;
  desk: THREE.PointLight;
  radarGlow: THREE.PointLight;
  alert: THREE.PointLight;
  alertBulb: THREE.MeshStandardMaterial;
  pendantShade: THREE.MeshStandardMaterial;
  deskShade: THREE.MeshStandardMaterial;
  screens: THREE.MeshStandardMaterial[]; // consoles' emissive panels
  ceilLamp?: THREE.MeshStandardMaterial; // ceiling fixtures' emissive (optional: film may scale it with look.lamp)
  handset: THREE.Group;
  tanks: THREE.Group[];
  dacha: THREE.Group;
  flags: { set(fade: number): void; lit(k: number[], glow?: number): void };
  phone: THREE.Group; // the original red phone on the table (the film hides it: the ringing phone is a props2 prop)
  boardGroup: THREE.Group; // the wall board of fifteen flags (x of its wall, y, z; faces +x)
  radarGroup: THREE.Group;
  setMap(kind: MapKind, ghost?: number): void;
  setSign(text: string, hot?: boolean): void;
  radar(angle: number, blips: number): void;
}

export function buildWorld(scene: THREE.Scene): World {
  const root = new THREE.Group();
  scene.add(root);
  const { w, d, h, z0, z1 } = ROOM;
  const hw = w / 2;

  // ---------------- shell: floor, rug, ceiling, walls, dado, beams, pillars, pipes, trays (roomset.ts)
  const M = makeMats();
  const trimM = new THREE.MeshStandardMaterial({ color: '#1a1a55', roughness: 0.7 });
  const pipeDark = new THREE.MeshStandardMaterial({ color: '#1e2a6a', roughness: 0.55, metalness: 0.5 });
  const shell = buildShell(root, ROOM, M);

  // ---------------- the map table
  const { x: tx, z: tz, top, w: tw } = TABLE;
  // the map sheet, under a thin wooden frame
  const painter = createMapPainter(4096);
  const mapCv = painter.canvas;
  const mapTex = new THREE.CanvasTexture(mapCv);
  mapTex.colorSpace = THREE.SRGBColorSpace;
  mapTex.anisotropy = 16;
  const mapMat = new THREE.MeshStandardMaterial({ map: mapTex, roughness: 0.85, emissive: '#ffffff', emissiveMap: mapTex, emissiveIntensity: 0.0 });
  const mapW = MAP_W;
  const mapH = MAP_H;
  plane(mapW, mapH, mapMat, root, tx, top + 0.004, tz + 0.02, -Math.PI / 2, 0);
  // the table itself: turned legs, apron, bevelled slab, leather blotter and the map's frame (roomset.ts)
  buildTable(root, TABLE, mapW, mapH, M);
  // loose maps and pencils on the table, in front
  const sheetM = new THREE.MeshStandardMaterial({ map: mapTex, roughness: 0.9, color: '#d8d0c0' });
  for (const [x, z, ry, s] of [[-0.9, 0.22, 0.2, 0.5], [0.55, 0.3, -0.35, 0.44]] as number[][]) {
    const sh = plane(0.62 * s * 2, 0.62 * s * 2 / MAP_ASPECT * 1.25, sheetM, root, tx + x, top + 0.006, tz + z, -Math.PI / 2, 0);
    sh.rotation.z = ry;
  }
  for (const [x, z, ry, col] of [[-0.1, 0.45, 0.5, '#ffc72a'], [0.95, 0.12, -0.9, '#e8363a']] as [number, number, number, string][]) {
    const p = buildPencil(col);
    p.position.set(tx + x, top + 0.006, tz + z);
    p.rotation.y = ry;
    root.add(p);
  }

  // ---------------- the red phone on the table
  const { group: phone, handset } = buildPhone();
  phone.position.copy(SPOT.phone);
  phone.rotation.y = 0.3;
  root.add(phone);

  // ---------------- the radar scope on the table (a CRT in a steel case)
  const { group: radar, draw: drawRadar } = buildRadar();
  radar.position.copy(SPOT.radar);
  radar.rotation.y = -0.4;
  root.add(radar);
  const radarGlow = new THREE.PointLight('#5aff80', 0, 2.2, 2);
  radarGlow.position.set(0.7, 1.25, -0.6);
  scene.add(radarGlow);
  drawRadar(0, 0);

  // ---------------- lamps: a brass desk lamp and a pendant over the table
  const deskShade = new THREE.MeshStandardMaterial({ color: '#ffb050', emissive: '#ffb860', emissiveIntensity: 2.2, roughness: 0.4, side: THREE.DoubleSide });
  const dl = buildDeskLamp(deskShade);
  dl.position.copy(SPOT.deskLamp);
  root.add(dl);
  const desk = new THREE.PointLight('#ffb35a', 0, 5, 2);
  desk.position.copy(SPOT.deskLamp).add(V(0.32, 0.5, 0.05));
  scene.add(desk);
  // pendant (roomset.ts: cord, rose, enamel dome shade, bulb, light cone, dust) and the light it throws
  const { pendantShade } = buildPendant(root, M, SPOT.pendant, h);
  const pendant = new THREE.PointLight('#ffd9a0', 0, 9, 1.6);
  pendant.position.copy(SPOT.pendant).add(V(0, -0.2, 0));
  scene.add(pendant);
  // the red alert beacon on the right wall, caged
  const { alertBulb } = buildAlertLamp(root, M, hw - 0.06, 2.9, -2.4);
  const alert = new THREE.PointLight('#ff2a1c', 0, 7, 1.7);
  alert.position.set(3.7, 2.85, -2.4);
  scene.add(alert);

  // ---------------- consoles: back wall and right wall
  const screens: THREE.MeshStandardMaterial[] = [];
  const consoleBox = (cx: number, _cy: number, cz: number, cw: number, _ch: number, _cd: number, ry: number, seed: number, hue: number) => buildConsole(root, M, screens, cx, cz, cw, ry, seed, hue);
  consoleBox(-1.6, 0, z0 + 0.45, 2.6, 1.5, 0.7, 0, 21, 160);
  consoleBox(1.9, 0, z0 + 0.45, 3.2, 1.5, 0.7, 0, 22, 200);
  consoleBox(hw - 0.45, 0, -2.0, 4.4, 1.5, 0.7, -Math.PI / 2, 23, 40);
  consoleBox(hw - 0.45, 0, 3.2, 2.6, 1.5, 0.7, -Math.PI / 2, 24, 120);
  consoleBox(-hw + 0.45, 0, 2.6, 3.0, 1.5, 0.7, Math.PI / 2, 25, 180);

  // ---------------- the wall map and the date sign on the back wall
  const wallMap = plane(WALL_MAP_W, WALL_MAP_H, mapMat, root, SPOT.wallMap.x, SPOT.wallMap.y, z0 + 0.03);
  box(WALL_MAP_W + 0.16, 0.07, 0.07, trimM, root, 0, SPOT.wallMap.y + WALL_MAP_H / 2 + 0.035, z0 + 0.05, false);
  box(WALL_MAP_W + 0.16, 0.07, 0.07, trimM, root, 0, SPOT.wallMap.y - WALL_MAP_H / 2 - 0.035, z0 + 0.05, false);
  void wallMap;
  const scv = document.createElement('canvas');
  scv.width = 1024;
  scv.height = 126;
  const sctx = scv.getContext('2d')!;
  const stex = new THREE.CanvasTexture(scv);
  stex.colorSpace = THREE.SRGBColorSpace;
  stex.anisotropy = 8;
  const signMat = new THREE.MeshStandardMaterial({ map: stex, emissive: '#ffffff', emissiveMap: stex, emissiveIntensity: 1.6, roughness: 0.4 });
  plane(3.4, 0.42, signMat, root, SPOT.sign.x, SPOT.sign.y, z0 + 0.04);
  box(3.52, 0.5, 0.05, pipeDark, root, SPOT.sign.x, SPOT.sign.y, z0 + 0.02, false);
  const drawSign = (text: string, hot: boolean) => {
    const c = sctx;
    c.fillStyle = '#120a06';
    c.fillRect(0, 0, 1024, 126);
    c.font = '800 90px "Archivo Black", Inter, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = hot ? '#ff5a3a' : '#ffb347';
    c.shadowColor = hot ? '#ff3a1a' : '#ff9a1a';
    c.shadowBlur = 18;
    c.fillText(text, 512, 66);
    c.shadowBlur = 0;
    stex.needsUpdate = true;
  };

  // ---------------- posters, doors, clock, notice boards, vents, speakers, side desks, chairs, cabinets (roomset.ts)
  const frameM = new THREE.MeshStandardMaterial({ color: '#2a2a6a', roughness: 0.6 });
  buildDressing(root, ROOM, M);
  buildRig(scene, root, ROOM);
  buildFlightDetail(root, M, ROOM, SPOT.wallMap.y, WALL_MAP_W, WALL_MAP_H);

  // ---------------- toy tanks and a little dacha on the map table (the film moves them by word time)
  const tanks: THREE.Group[] = [];
  for (let i = 0; i < 6; i++) {
    const t = buildTank();
    t.position.set(0, -5, 0);
    root.add(t);
    tanks.push(t);
  }
  const dacha = buildDacha();
  dacha.position.copy(mapPos(34.0, 44.4));
  root.add(dacha);

  // ---------------- fifteen flags on a board, left wall: the new flags that never rise (plain stripes in the fifteen colours)
  const board = buildFlagBoard(['#e8363a', ...FLAG_COLORS]);
  board.group.position.set(-hw + 0.04, 2.0, -2.0);
  board.group.rotation.y = Math.PI / 2;
  root.add(board.group);

  return {
    pendant,
    desk,
    radarGlow,
    alert,
    alertBulb,
    pendantShade,
    deskShade,
    screens,
    ceilLamp: shell.ceilLamp,
    handset,
    tanks,
    dacha,
    flags: { set: board.set, lit: board.lit },
    phone,
    boardGroup: board.group,
    radarGroup: radar,
    setMap: (kind, ghost = 0) => {
      painter.paint(kind, ghost);
      mapTex.needsUpdate = true;
    },
    setSign: (text, hot = false) => drawSign(text, hot),
    radar: drawRadar,
  };
}
