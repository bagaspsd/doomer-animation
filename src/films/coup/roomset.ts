// roomset: the bunker's architecture, furniture and light rig (ROOM agent). world.ts calls these in place of its old
// primitive boxes. Units are metres, y up; the camera mostly sits at +z looking at the back wall (z = -6).
import * as THREE from 'three';
import { rng } from '../../engine/util';
import {
  bevelRect, blotches, ceilTex, concreteTex, cyl, dadoTex, dustMotes, drawTex, floorTex, glowDecal, lightCone, lines, mixHex, place, projUV, quad, rbox, rgb,
  brushedTex, fabricTex, radialTex, rivet, sbox, scratches, shade, shadowDecal, speckle, std, steelTex, texMat, texSet, torus, wallPanelTex, woodTex, Ctx,
} from './roomkit';

export interface Dims { w: number; d: number; h: number; z0: number; z1: number }
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const PI = Math.PI;
const DADO = 1.15; // dado height; the chair rail sits on it

// ---------------------------------------------------------------- shared materials (built once per world)
function brushedStd(color: string, rough: number, metal: number, seed: number, streak: number) {
  const t = brushedTex(seed, streak);
  const m = std(color, { rough: Math.min(1, rough * 1.9), metal, bump: t.bump, bumpScale: 0.5 });
  m.roughnessMap = t.bump;
  return m;
}
export function makeMats() {
  const wall = texMat(wallPanelTex('#2ca8c4', 4), { rough: 0.48, metal: 0.12, bumpScale: 2.2 });
  const dado = texMat(dadoTex('#2f45b8', 6), { rough: 0.42, metal: 0.2, bumpScale: 2.4 });
  const floor = texMat(floorTex('#4b49a8', '#5c54c0', 3), { rough: 0.34, metal: 0.05, bumpScale: 1.6 });
  const ceil = texMat(ceilTex('#4a4cb0', 8), { rough: 0.85, bumpScale: 1.2 });
  const beam = texMat(concreteTex('#3d49b4', 9), { rough: 0.8, bumpScale: 1.5 });
  const pillar = texMat(concreteTex('#40b4d2', 12), { rough: 0.7, bumpScale: 1.5 });
  const wood = texMat(woodTex('#e08a2a', 14), { rough: 0.38, bumpScale: 1.2, env: 1.3, rmap: true });
  const woodDark = texMat(woodTex('#a85218', 15), { rough: 0.42, bumpScale: 1.2, env: 1.2, rmap: true });
  const woodMid = texMat(woodTex('#c46e20', 16, 0.1), { rough: 0.4, bumpScale: 1.0, env: 1.2, rmap: true });
  const steelBlue = texMat(steelTex('#5d86c8', 17), { rough: 0.45, metal: 0.45, bumpScale: 1.0, rmap: true });
  const steelGrey = texMat(steelTex('#9eb4d8', 18), { rough: 0.45, metal: 0.5, bumpScale: 1.0, rmap: true });
  const console_ = texMat(steelTex('#3d58a8', 19), { rough: 0.5, metal: 0.4, bumpScale: 1.0, rmap: true });
  return {
    wall, dado, floor, ceil, beam, pillar, wood, woodDark, woodMid, steelBlue, steelGrey, console_,
    navy: std('#1b2670', { rough: 0.45, metal: 0.3 }),
    navyDark: std('#10164f', { rough: 0.5, metal: 0.3 }),
    orange: std('#f4a42e', { rough: 0.32, metal: 0.55 }),
    orangeDeep: std('#ec7a22', { rough: 0.35, metal: 0.5 }),
    red: std('#ff4a52', { rough: 0.35, metal: 0.4 }),
    teal: std('#22c4b4', { rough: 0.35, metal: 0.45 }),
    cream: std('#ffeccb', { rough: 0.55 }),
    brass: brushedStd('#ffcb55', 0.3, 0.85, 31, 0.5),
    chrome: brushedStd('#dfe9ff', 0.22, 0.9, 32, 0.25),
    fabric: texMat(fabricTex('#2f6fd0', 33), { rough: 0.95, bumpScale: 1.6, env: 0.4 }),
    fabricRed: texMat(fabricTex('#d8382f', 34), { rough: 0.95, bumpScale: 1.6, env: 0.4 }),
    black: std('#1a1630', { rough: 0.5, metal: 0.2 }),
    rubber: std('#262046', { rough: 0.9 }),
    paper: std('#fff6e0', { rough: 0.85 }),
    ceilLamp: std('#eaf6ff', { rough: 0.3, emissive: '#d4ecff', ei: 2.0 }),
    warmLamp: std('#fff0cf', { rough: 0.3, emissive: '#ffd9a0', ei: 1.3 }),
  };
}
export type Mats = ReturnType<typeof makeMats>;

// ---------------------------------------------------------------- small textured things
function plateTex(text: string, w: number, h: number, bg: string, fg: string, font = '700 60px "Archivo Black", Inter, sans-serif', border = true) {
  return drawTex(w, h, (c) => {
    c.fillStyle = bg;
    c.fillRect(0, 0, w, h);
    if (border) {
      c.strokeStyle = fg;
      c.lineWidth = Math.max(3, h * 0.05);
      c.strokeRect(h * 0.1, h * 0.1, w - h * 0.2, h * 0.8);
    }
    c.fillStyle = fg;
    c.font = font;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(text, w / 2, h / 2 + 2);
  });
}
function plate(text: string, pw: number, ph: number, bg: string, fg: string, parent: THREE.Object3D, x: number, y: number, z: number, ry = 0, size = 60, mats?: Mats) {
  const px = 256;
  const py = Math.round((256 * ph) / pw);
  const t = plateTex(text, px, py, bg, fg, `700 ${size}px "Archivo Black", Inter, sans-serif`);
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = ry;
  parent.add(g);
  rbox(pw, ph, 0.012, 0.004, mats ? mats.navy : std('#1b2670'), g, 0, 0, 0);
  quad(pw - 0.012, ph - 0.012, std('#ffffff', { map: t.map, rough: 0.5 }), g, 0, 0, 0.0075);
  return g;
}
const hazardTex = (a: string, b: string) => texSet(256, 256, 0.3, 0.3, (c, bb) => {
  c.fillStyle = a;
  c.fillRect(0, 0, 256, 256);
  c.fillStyle = b;
  for (let i = -4; i < 8; i++) {
    c.beginPath();
    c.moveTo(i * 64, 0);
    c.lineTo(i * 64 + 32, 0);
    c.lineTo(i * 64 + 32 + 256, 256);
    c.lineTo(i * 64 + 256, 256);
    c.closePath();
    c.fill();
  }
  bb.fillStyle = '#909090';
  bb.fillRect(0, 0, 256, 256);
}, 1);

function gaugeTex(seed: number, max = 10) {
  return drawTex(256, 256, (c, _b, r) => {
    c.fillStyle = '#12123a';
    c.beginPath();
    c.arc(128, 128, 126, 0, 7);
    c.fill();
    c.fillStyle = '#fff6e0';
    c.beginPath();
    c.arc(128, 128, 112, 0, 7);
    c.fill();
    c.strokeStyle = '#1a1630';
    c.lineWidth = 5;
    for (let i = 0; i <= max; i++) {
      const a = PI * 0.75 + (i * PI * 1.5) / max;
      c.beginPath();
      c.moveTo(128 + Math.cos(a) * 84, 128 + Math.sin(a) * 84);
      c.lineTo(128 + Math.cos(a) * 104, 128 + Math.sin(a) * 104);
      c.stroke();
    }
    c.fillStyle = '#ff4a52';
    c.beginPath();
    c.arc(128, 128, 104, PI * 0.75 + PI * 1.5 * 0.8, PI * 2.25, false);
    c.arc(128, 128, 90, PI * 2.25, PI * 0.75 + PI * 1.5 * 0.8, true);
    c.fill();
    const a = PI * 0.75 + r() * PI * 1.1;
    c.strokeStyle = '#cc2a30';
    c.lineWidth = 7;
    c.beginPath();
    c.moveTo(128, 128);
    c.lineTo(128 + Math.cos(a) * 88, 128 + Math.sin(a) * 88);
    c.stroke();
    c.fillStyle = '#1a1630';
    c.beginPath();
    c.arc(128, 128, 11, 0, 7);
    c.fill();
    // glass glare
    const g = c.createLinearGradient(0, 0, 256, 256);
    g.addColorStop(0, 'rgba(255,255,255,0.35)');
    g.addColorStop(0.45, 'rgba(255,255,255,0)');
    c.fillStyle = g;
    c.beginPath();
    c.arc(128, 128, 112, 0, 7);
    c.fill();
  }, seed);
}
function gauge(parent: THREE.Object3D, M: Mats, x: number, y: number, z: number, ry: number, rad = 0.08, seed = 1) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = ry;
  parent.add(g);
  cyl(rad * 1.18, rad * 1.18, 0.05, M.brass, g, 0, 0, 0.025, 'z', 20);
  const t = gaugeTex(seed);
  const face = new THREE.Mesh(new THREE.CircleGeometry(rad, 24), std('#ffffff', { map: t.map, rough: 0.25 }));
  face.position.z = 0.052;
  g.add(face);
  torus(rad * 1.1, rad * 0.14, M.brass, g, 0, 0, 0.052, 'z');
  return g;
}

// ---------------------------------------------------------------- pipes, trays, vents
function pipeRun(root: THREE.Object3D, M: Mats, axis: 'x' | 'y' | 'z', x: number, y: number, z: number, len: number, rad: number, m: THREE.Material, step = 2.0, hang = true) {
  cyl(rad, rad, len, m, root, x, y, z, axis, 16);
  const n = Math.floor(len / step);
  for (let k = 0; k <= n; k++) {
    const t = -len / 2 + (len - (n - 1) * step) / 2 + k * step - (k === 0 ? 0 : 0);
    const o = t + (k === 0 ? 0 : 0);
    const px = axis === 'x' ? x + o : x;
    const py = axis === 'y' ? y + o : y;
    const pz = axis === 'z' ? z + o : z;
    if (Math.abs(o) > len / 2 - 0.05) continue;
    // flange: a fat disc and a thinner ring of bolts
    cyl(rad * 1.38, rad * 1.38, 0.045, M.navyDark, root, px, py, pz, axis, 16);
    cyl(rad * 1.2, rad * 1.2, 0.07, M.chrome, root, px, py, pz, axis, 12);
    if (hang && axis !== 'y') {
      const hp = axis === 'z' ? [px, py, pz + step * 0.5] : [px + step * 0.5, py, pz];
      if (Math.abs(axis === 'z' ? hp[2] - z : hp[0] - x) < len / 2 - 0.2) {
        cyl(rad * 1.12, rad * 1.12, 0.05, M.navyDark, root, hp[0], hp[1], hp[2], axis, 12);
        const rodH = 3.5 - py - rad;
        if (rodH > 0.05 && rodH < 0.8) cyl(0.008, 0.008, rodH, M.black, root, hp[0], py + rad + rodH / 2, hp[2], 'y', 6);
      }
    }
  }
}
function valve(root: THREE.Object3D, M: Mats, x: number, y: number, z: number, rad: number, handle = '#ff4a52') {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  root.add(g);
  rbox(rad * 2.6, rad * 2.4, rad * 2.6, rad * 0.5, M.orangeDeep, g, 0, 0, 0, { seg: 1 });
  cyl(rad * 0.28, rad * 0.28, rad * 2.2, M.chrome, g, 0, rad * 1.8, 0, 'y', 8);
  const wheel = torus(rad * 1.2, rad * 0.16, std(handle, { rough: 0.4, metal: 0.3 }), g, 0, rad * 2.9, 0, 'y');
  for (let i = 0; i < 3; i++) {
    const s = cyl(rad * 0.08, rad * 0.08, rad * 2.4, wheel.material as THREE.Material, g, 0, rad * 2.9, 0, 'x', 6);
    s.rotation.y = (i * PI) / 3;
  }
}
function cableTray(root: THREE.Object3D, M: Mats, axis: 'x' | 'z', x: number, y: number, z: number, len: number, width: number, seed: number) {
  const r = rng(seed);
  const g = new THREE.Group();
  g.position.set(x, y, z);
  if (axis === 'x') g.rotation.y = PI / 2;
  root.add(g);
  // local: runs along z, width along x
  rbox(width, 0.02, len, 0.006, M.steelGrey, g, 0, -0.04, 0);
  for (const s of [-1, 1]) rbox(0.022, 0.085, len, 0.006, M.steelGrey, g, (s * width) / 2, 0, 0);
  const cols = ['#1a1630', '#ff4a52', '#2e7bff', '#ffcb3a', '#18c9a8', '#1a1630', '#e8e0ff'];
  const n = 5;
  for (let i = 0; i < n; i++) {
    const cx = (-width / 2 + 0.05) + (i + 0.5) * ((width - 0.1) / n);
    const rad = 0.013 + r() * 0.01;
    cyl(rad, rad, len, std(cols[Math.floor(r() * cols.length)], { rough: 0.55 }), g, cx, -0.02 + rad, 0, 'z', 8);
  }
  for (let k = -len / 2 + 0.5; k < len / 2 - 0.1; k += 1.0) rbox(width + 0.07, 0.016, 0.03, 0.005, M.black, g, 0, -0.045, k);
  return g;
}
function ventGrille(root: THREE.Object3D, M: Mats, x: number, y: number, z: number, ry: number, w: number, h: number) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = ry;
  root.add(g);
  rbox(w + 0.08, h + 0.08, 0.05, 0.015, M.steelGrey, g, 0, 0, 0.0);
  rbox(w, h, 0.03, 0.01, M.black, g, 0, 0, 0.02);
  const n = Math.floor(h / 0.045);
  for (let i = 0; i < n; i++) {
    const s = rbox(w - 0.02, 0.012, 0.04, 0.004, M.steelBlue, g, 0, -h / 2 + 0.03 + i * ((h - 0.05) / (n - 1)), 0.035);
    s.rotation.x = -0.45;
  }
  for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) cyl(0.011, 0.011, 0.012, M.chrome, g, (sx * (w + 0.04)) / 2, (sy * (h + 0.04)) / 2, 0.028, 'z', 8, { layer: 1 });
  return g;
}
function bulkhead(root: THREE.Object3D, M: Mats, x: number, y: number, z: number, ry: number, warm = true) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = ry;
  root.add(g);
  rbox(0.2, 0.26, 0.04, 0.012, M.navyDark, g, 0, 0, 0.02);
  const bulbM = warm ? M.warmLamp : M.ceilLamp;
  const glass = new THREE.Mesh(new THREE.SphereGeometry(0.075, 14, 10), bulbM);
  glass.position.set(0, 0, 0.1);
  g.add(glass);
  torus(0.085, 0.009, M.chrome, g, 0, 0, 0.06, 'z');
  torus(0.085, 0.009, M.chrome, g, 0, 0, 0.14, 'z');
  for (let i = 0; i < 6; i++) {
    const a = (i * PI) / 3;
    cyl(0.005, 0.005, 0.1, M.chrome, g, Math.cos(a) * 0.085, Math.sin(a) * 0.085, 0.1, 'z', 5, { layer: 1 });
  }
  glowDecal(1.3, 1.3, warm ? '#ffcb7a' : '#bfe6ff', 0.16, g, 0, 0, 0.012, 0, 0);
  return g;
}

// ---------------------------------------------------------------- the shell
export function buildShell(root: THREE.Group, D: Dims, M: Mats) {
  const { w, d, h, z0, z1 } = D;
  const hw = w / 2;
  const zc = (z0 + z1) / 2;
  const hh = h - DADO - 0.05; // plane above the dado

  quad(w, d, M.floor, root, 0, 0, zc, -PI / 2, 0, 0, true);
  quad(w, d, M.ceil, root, 0, h, zc, PI / 2, 0, 0, true);
  const yw = DADO + 0.05 + hh / 2;
  quad(w, hh, M.wall, root, 0, yw, z0, 0, 0, 0, true);
  quad(w, hh, M.wall, root, 0, yw, z1, 0, PI, 0, true);
  quad(d, hh, M.wall, root, -hw, yw, zc, 0, PI / 2, 0, true);
  quad(d, hh, M.wall, root, hw, yw, zc, 0, -PI / 2, 0, true);

  // dado: ribbed slabs, chair rail with an orange inlay, baseboard
  const slab = (sw: number, sd: number, x: number, z: number) => rbox(sw, DADO, sd, 0.01, M.dado, root, x, DADO / 2, z, { recv: true });
  slab(w, 0.07, 0, z0 + 0.035);
  slab(w, 0.07, 0, z1 - 0.035);
  slab(0.07, d, -hw + 0.035, zc);
  slab(0.07, d, hw - 0.035, zc);
  const railM = M.navy;
  const inlay = std('#ffb347', { rough: 0.35, metal: 0.4 });
  const rail = (sw: number, sd: number, x: number, z: number, face: [number, number, number]) => {
    rbox(sw, 0.06, sd, 0.02, railM, root, x, DADO + 0.03, z, { seg: 2 });
    // thin orange inlay on the room-facing side
    if (face[0] !== 0) rbox(0.004, 0.014, sw - 0.04, 0.002, inlay, root, x + face[0] * (sd / 2), DADO + 0.035, z, { layer: 1 });
    else rbox(sw - 0.04, 0.014, 0.004, 0.002, inlay, root, x, DADO + 0.035, z + face[2] * (sd / 2), { layer: 1 });
  };
  rail(w, 0.11, 0, z0 + 0.055, [0, 0, 1]);
  rail(w, 0.11, 0, z1 - 0.055, [0, 0, -1]);
  rail(0.11, d, -hw + 0.055, zc, [1, 0, 0]);
  rail(0.11, d, hw - 0.055, zc, [-1, 0, 0]);
  const baseM = std('#0e1450', { rough: 0.35, metal: 0.4 });
  rbox(w, 0.12, 0.1, 0.02, baseM, root, 0, 0.06, z0 + 0.05);
  rbox(w, 0.12, 0.1, 0.02, baseM, root, 0, 0.06, z1 - 0.05);
  rbox(0.1, 0.12, d, 0.02, baseM, root, -hw + 0.05, 0.06, zc);
  rbox(0.1, 0.12, d, 0.02, baseM, root, hw - 0.05, 0.06, zc);
  // corner guards
  for (const [x, z] of [[-hw + 0.03, z0 + 0.03], [hw - 0.03, z0 + 0.03], [-hw + 0.03, z1 - 0.03], [hw - 0.03, z1 - 0.03]]) rbox(0.08, h - 0.2, 0.08, 0.02, M.navy, root, x, h / 2 - 0.1, z);
  // wall base ambient occlusion + corner shading
  for (const [x, z, ry] of [[0, z0 + 0.12, PI], [0, z1 - 0.12, 0]] as number[][]) shadowDecal(w, 0.5, root, x, 0.13, z, -PI / 2, 0, 0.5, 'edge').rotation.z = ry;
  // ceiling edges: a darker band where walls meet the ceiling
  for (const [x, z, ry] of [[0, z0 + 0.14, 0], [0, z1 - 0.14, PI]] as number[][]) shadowDecal(w, 0.5, root, x, h - 0.01, z, PI / 2, 0, 0.45, 'edge').rotation.z = ry;

  // ceiling: beams across, ribs along: coffers with ceiling lamps
  for (const z of [z0 + 1.5, z0 + 4.5, z0 + 7.5, z0 + 10.5]) {
    rbox(w, 0.34, 0.42, 0.035, M.beam, root, 0, h - 0.17, z, { seg: 2, shadow: true });
    rbox(w, 0.04, 0.5, 0.015, M.navy, root, 0, h - 0.34, z);
    rbox(w - 0.1, 0.012, 0.1, 0.004, inlay, root, 0, h - 0.362, z, { layer: 1 });
  }
  for (const x of [-2.1, 2.1]) rbox(0.22, 0.2, d, 0.03, M.beam, root, x, h - 0.1, zc, { seg: 2 });
  const ceilLamp = M.ceilLamp;
  for (const x of [-3.15, 3.15])
    for (const z of [z0 + 3, z0 + 6, z0 + 9]) {
      rbox(1.3, 0.07, 0.32, 0.02, M.steelGrey, root, x, h - 0.04, z, { shadow: false });
      rbox(1.16, 0.025, 0.22, 0.008, ceilLamp, root, x, h - 0.092, z, { shadow: false });
      glowDecal(2.6, 1.3, '#bfe0ff', 0.15, root, x, h - 0.02, z, PI / 2, 0);
    }

  // duct run along the ceiling, left of centre
  const duct = M.steelBlue;
  rbox(0.5, 0.34, d - 0.4, 0.03, duct, root, -1.75, h - 0.47, zc, { seg: 1, shadow: true });
  for (let z = z0 + 0.8; z < z1 - 0.5; z += 1.5) rbox(0.56, 0.4, 0.07, 0.02, M.navy, root, -1.75, h - 0.47, z);
  for (let z = z0 + 1.55; z < z1 - 0.5; z += 3) {
    rbox(0.4, 0.015, 0.4, 0.004, M.black, root, -1.75, h - 0.644, z, { layer: 1 });
    for (let k = 0; k < 4; k++) rbox(0.4, 0.008, 0.02, 0.003, M.steelGrey, root, -1.75, h - 0.648, z - 0.15 + k * 0.1, { layer: 1 });
  }

  // pipes: along z, across x
  pipeRun(root, M, 'z', -3.5, 3.15, zc, d - 0.1, 0.1, M.orange, 2.4);
  pipeRun(root, M, 'z', -3.2, 3.22, zc, d - 0.1, 0.055, M.red, 2.4, false);
  pipeRun(root, M, 'z', 3.4, 3.1, zc, d - 0.1, 0.125, M.orange, 3.0);
  pipeRun(root, M, 'z', 2.95, 3.28, zc, d - 0.1, 0.05, M.teal, 2.4, false);
  pipeRun(root, M, 'z', 2.55, 3.3, zc, d - 0.1, 0.04, M.navyDark, 2.4, false);
  for (const z of [-4.2, 0.4, 3.6]) pipeRun(root, M, 'x', 0, 2.98, z, w - 0.1, 0.07, M.orange, 2.1);
  // wall pipe runs with brackets
  for (const [wx, ry, y, rad, col] of [[-hw + 0.1, 0, 2.55, 0.045, M.teal], [hw - 0.1, 0, 3.0, 0.05, M.orange]] as [number, number, number, number, THREE.Material][]) {
    void ry;
    cyl(rad, rad, d - 0.4, col, root, wx, y, zc, 'z', 12);
    for (let z = z0 + 1; z < z1 - 0.5; z += 1.2) {
      rbox(0.04, 0.025, 0.1, 0.008, M.navyDark, root, wx + (wx < 0 ? -0.05 : 0.05), y, z);
      cyl(rad * 1.25, rad * 1.25, 0.04, M.navyDark, root, wx, y, z, 'z', 10);
    }
  }
  // valves and gauges on the long left pipe
  valve(root, M, -3.5, 3.15 - 0.2, zc - 0.5, 0.07);
  valve(root, M, 3.4, 3.1 - 0.24, zc + 1.4, 0.09, '#ffcb3a');
  gauge(root, M, -hw + 0.05, 2.25, 0.8, PI / 2, 0.075, 3);
  gauge(root, M, hw - 0.05, 2.25, 3.4, -PI / 2, 0.075, 5);
  // cable trays on both side walls near the ceiling
  cableTray(root, M, 'z', -hw + 0.3, 2.9, zc, d - 0.6, 0.36, 41);
  cableTray(root, M, 'z', hw - 0.3, 2.82, zc, d - 0.6, 0.36, 42);
  for (const sx of [-1, 1]) for (let z = z0 + 1.2; z < z1 - 0.6; z += 2.4) {
    rbox(0.3, 0.025, 0.04, 0.006, M.navyDark, root, sx * (hw - 0.17), sx < 0 ? 2.855 : 2.775, z, { layer: 1 });
  }
  // vertical cable drops from the ceiling down to the consoles (flank the wall map)
  const cr = rng(51);
  for (const x of [-2.6, 2.6]) {
    for (let i = 0; i < 4; i++) {
      const cx = x + (i - 1.5) * 0.028;
      const rad = 0.011 + cr() * 0.007;
      cyl(rad, rad, 1.75, std(['#1a1630', '#ff4a52', '#2e7bff', '#ffcb3a'][i], { rough: 0.55 }), root, cx, 2.55, z0 + 0.14, 'y', 6);
    }
    for (const y of [1.9, 2.5, 3.0]) rbox(0.14, 0.03, 0.03, 0.008, M.navyDark, root, x, y, z0 + 0.14, { layer: 1 });
  }

  // pillars: shaft, plinth, hazard band, capital
  const hz = texMat(hazardTex('#ffb42e', '#1b2670'), { rough: 0.5, metal: 0.2 });
  const pillar = (x: number, z: number) => {
    rbox(0.56, h, 0.56, 0.035, M.pillar, root, x, h / 2, z, { seg: 2, shadow: true });
    rbox(0.62, DADO, 0.62, 0.025, M.dado, root, x, DADO / 2, z, { shadow: true });
    rbox(0.68, 0.07, 0.68, 0.025, M.navy, root, x, DADO + 0.035, z, { seg: 2 });
    rbox(0.7, 0.2, 0.7, 0.03, M.navyDark, root, x, 0.1, z, { seg: 2 });
    rbox(0.64, 0.1, 0.64, 0.01, hz, root, x, 0.3, z);
    rbox(0.72, 0.12, 0.72, 0.03, M.navy, root, x, h - 0.6, z, { seg: 2 });
    rbox(0.64, 0.14, 0.64, 0.03, M.beam, root, x, h - 0.5, z, { seg: 2 });
    rbox(0.78, 0.1, 0.78, 0.03, M.beam, root, x, h - 0.64, z, { seg: 2 });
    rbox(0.5, 0.016, 0.5, 0.004, inlay, root, x, h - 0.68, z, { layer: 1 });
    plate('A-' + (Math.abs(Math.round(x * 10 + z)) % 9 + 1), 0.2, 0.12, '#ffb347', '#1b2670', root, x, 1.7, z + (z < 0 ? 0.287 : 0.287), 0, 80, M);
  };
  pillar(-3.0, -4.5);
  pillar(3.0, -4.5);
  pillar(-3.0, 1.5);
  pillar(3.0, 1.5);
  // a vertical pipe up the back-left pillar
  cyl(0.05, 0.05, h - 0.6, M.orange, root, -2.58, (h - 0.6) / 2 + 0.2, -4.2, 'y', 12);
  for (const y of [0.6, 1.4, 2.2, 2.9]) cyl(0.07, 0.07, 0.05, M.navyDark, root, -2.58, y, -4.2, 'y', 12);
  // conduit boxes on the front pillars
  rbox(0.16, 0.2, 0.08, 0.02, M.steelGrey, root, 3.0, 1.35, 1.82);
  rbox(0.16, 0.2, 0.08, 0.02, M.steelGrey, root, -3.0, 1.35, 1.82);

  // floor: rug, hazard threshold, drain, cable cover; contact shadows
  const rugTex = rugTexture();
  const rugM = std('#ffffff', { map: rugTex.map, bump: rugTex.bump, rough: 0.95, bumpScale: 1.0 });
  rbox(5.2, 0.022, 3.7, 0.008, rugM, root, 0, 0.011, -1.4, { uvo: [0, 0] });
  // fix rug uv to the full 0..1 canvas
  const rugMesh = root.children[root.children.length - 1] as THREE.Mesh;
  fitUV(rugMesh.geometry, 5.2, 3.7);
  shadowDecal(5.6, 4.1, root, 0, 0.0125, -1.4, -PI / 2, 0, 0.35);
  // drain grate and cable cover
  const grate = texMat(texSet(256, 256, 0.5, 0.5, (c, b) => {
    c.fillStyle = '#1b2670';
    c.fillRect(0, 0, 256, 256);
    c.fillStyle = '#0a0828';
    for (let i = 0; i < 8; i++) c.fillRect(20, 20 + i * 28, 216, 14);
    bevelRect(c, b, 6, 6, 244, 244, 6, 0.4, 0.4);
    b.fillStyle = '#c0c0c0';
    for (let i = 0; i < 8; i++) b.fillRect(20, 34 + i * 28, 216, 14);
  }, 7), { rough: 0.4, metal: 0.6 });
  rbox(0.5, 0.02, 0.5, 0.006, grate, root, 2.7, 0.01, 3.4, { layer: 0 });
  rbox(0.5, 0.02, 0.5, 0.006, grate, root, -1.4, 0.01, 4.6, { layer: 0 });
  const cover = std('#ffcb3a', { rough: 0.5 });
  rbox(2.3, 0.035, 0.16, 0.014, cover, root, 2.9, 0.0175, -0.55, { seg: 1 });
  rbox(2.3, 0.01, 0.04, 0.004, M.black, root, 2.9, 0.036, -0.55, { layer: 1 });
  rbox(0.1, 0.03, 0.18, 0.01, M.navyDark, root, 1.7, 0.015, -0.55);
  void blotches; void speckle; void scratches; void shade; void mixHex; void lines; void rivet; void sbox; void place; void projUV;
  return { ceilLamp: M.ceilLamp };
}

function fitUV(g: THREE.BufferGeometry, w: number, d: number) {
  g.computeBoundingBox();
  const p = g.attributes.position as THREE.BufferAttribute;
  const n = g.attributes.normal as THREE.BufferAttribute;
  const uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const top = n.getY(i) > 0.5;
    uv.setXY(i, top ? p.getX(i) / w + 0.5 : 0.01, top ? 0.5 - p.getZ(i) / d : 0.01);
  }
  uv.needsUpdate = true;
}

function rugTexture() {
  return drawTex(1024, 720, (c, b, r) => {
    const W = 1024;
    const H = 720;
    c.fillStyle = '#126a7c';
    c.fillRect(0, 0, W, H);
    // woven noise
    for (let i = 0; i < 9000; i++) {
      c.fillStyle = r() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.08)';
      c.fillRect(r() * W, r() * H, 6, 1.5);
    }
    // field medallions
    c.strokeStyle = 'rgba(255,214,110,0.55)';
    c.lineWidth = 3;
    for (let i = 0; i < 7; i++) {
      const x = 170 + i * 114;
      c.beginPath();
      c.moveTo(x, H / 2 - 70);
      c.lineTo(x + 40, H / 2);
      c.lineTo(x, H / 2 + 70);
      c.lineTo(x - 40, H / 2);
      c.closePath();
      c.stroke();
      c.beginPath();
      c.arc(x, H / 2, 10, 0, 7);
      c.stroke();
    }
    // bands
    const band = (inset: number, wd: number, col: string) => {
      c.strokeStyle = col;
      c.lineWidth = wd;
      c.strokeRect(inset, inset, W - inset * 2, H - inset * 2);
    };
    band(26, 18, '#ffcb55');
    band(54, 6, '#1b2670');
    band(80, 3, '#ffcb55');
    // border pattern: little diamonds along the outer band
    c.fillStyle = '#1b2670';
    for (let x = 60; x < W - 40; x += 36) for (const y of [40, H - 40]) {
      c.beginPath();
      c.moveTo(x, y - 7);
      c.lineTo(x + 7, y);
      c.lineTo(x, y + 7);
      c.lineTo(x - 7, y);
      c.closePath();
      c.fill();
    }
    for (let y = 60; y < H - 40; y += 36) for (const x of [40, W - 40]) {
      c.beginPath();
      c.moveTo(x, y - 7);
      c.lineTo(x + 7, y);
      c.lineTo(x, y + 7);
      c.lineTo(x - 7, y);
      c.closePath();
      c.fill();
    }
    blotches(c, W, H, r, 12, 60, 180, ['#000000', '#ff7a8a'], 0.08);
    // fringe edges are cut by the box; bump: weave
    for (let i = 0; i < 6000; i++) {
      b.fillStyle = r() > 0.5 ? '#a0a0a0' : '#606060';
      b.fillRect(r() * W, r() * H, 5, 1.5);
    }
  }, 21);
}

// ---------------------------------------------------------------- the map table (frame, legs, apron)
export function buildTable(root: THREE.Group, T: { x: number; z: number; top: number; w: number; d: number }, mapW: number, mapH: number, M: Mats) {
  const { x: tx, z: tz, top, w: tw, d: td } = T;
  const g = new THREE.Group();
  root.add(g);
  const leather = std('#12805f', { rough: 0.7, bump: noiseBump(11), bumpScale: 0.6 });
  // top slab (planks) with a bevelled edge, under-moulding and apron
  rbox(tw, 0.06, td, 0.022, M.wood, g, tx, top - 0.03, tz, { seg: 2, shadow: true });
  rbox(tw - 0.06, 0.05, td - 0.06, 0.015, M.woodDark, g, tx, top - 0.085, tz, { seg: 1, shadow: true });
  rbox(tw - 0.22, 0.16, td - 0.22, 0.02, M.woodMid, g, tx, top - 0.19, tz, { shadow: true });
  // raised outer rim and the green leather blotter inside it
  const rim = 0.09;
  const ry = top + 0.011;
  rbox(tw, 0.022, rim, 0.01, M.woodDark, g, tx, ry, tz - td / 2 + rim / 2, { seg: 1 });
  rbox(tw, 0.022, rim, 0.01, M.woodDark, g, tx, ry, tz + td / 2 - rim / 2, { seg: 1 });
  rbox(rim, 0.022, td - 2 * rim + 0.02, 0.01, M.woodDark, g, tx - tw / 2 + rim / 2, ry, tz, { seg: 1 });
  rbox(rim, 0.022, td - 2 * rim + 0.02, 0.01, M.woodDark, g, tx + tw / 2 - rim / 2, ry, tz, { seg: 1 });
  rbox(tw - 2 * rim + 0.02, 0.002, td - 2 * rim + 0.02, 0.0009, leather, g, tx, top + 0.0005, tz, { layer: 0 });
  // brass inlay lines
  const brass = M.brass;
  rbox(tw - 2 * rim + 0.02, 0.006, 0.012, 0.003, brass, g, tx, top + 0.008, tz - td / 2 + rim + 0.002, { layer: 1 });
  rbox(tw - 2 * rim + 0.02, 0.006, 0.012, 0.003, brass, g, tx, top + 0.008, tz + td / 2 - rim - 0.002, { layer: 1 });
  rbox(0.012, 0.006, td - 2 * rim, 0.003, brass, g, tx - tw / 2 + rim + 0.002, top + 0.008, tz, { layer: 1 });
  rbox(0.012, 0.006, td - 2 * rim, 0.003, brass, g, tx + tw / 2 - rim - 0.002, top + 0.008, tz, { layer: 1 });
  // the map's own moulding: a thin dark-wood frame with a brass lip
  const mz = tz + 0.02;
  const fm = M.woodDark;
  const fr = (fw: number, fd: number, x: number, z: number) => rbox(fw, 0.022, fd, 0.008, fm, g, x, top + 0.012, z);
  fr(mapW + 0.12, 0.06, tx, mz - mapH / 2 - 0.03);
  fr(mapW + 0.12, 0.06, tx, mz + mapH / 2 + 0.03);
  fr(0.06, mapH, tx - mapW / 2 - 0.03, mz);
  fr(0.06, mapH, tx + mapW / 2 + 0.03, mz);
  rbox(mapW + 0.014, 0.008, 0.01, 0.003, brass, g, tx, top + 0.022, mz - mapH / 2 - 0.004, { layer: 1 });
  rbox(mapW + 0.014, 0.008, 0.01, 0.003, brass, g, tx, top + 0.022, mz + mapH / 2 + 0.004, { layer: 1 });
  // brass corner caps and clasps
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    rbox(0.13, 0.03, 0.13, 0.012, brass, g, tx + sx * (tw / 2 - 0.065), top + 0.015, tz + sz * (td / 2 - 0.065), { shadow: false });
    rbox(0.06, 0.04, 0.06, 0.015, brass, g, tx + sx * (tw / 2 - 0.17), top - 0.255, tz + sz * (td / 2 - 0.17), { shadow: false });
  }
  // turned legs (lathe) with brass feet
  const pts: THREE.Vector2[] = [];
  const prof: [number, number][] = [[0.04, 0], [0.06, 0.012], [0.06, 0.05], [0.04, 0.07], [0.036, 0.12], [0.044, 0.3], [0.05, 0.42], [0.07, 0.5], [0.07, 0.56], [0.055, 0.6], [0.075, 0.64], [0.075, 0.7]];
  for (const [r, y] of prof) pts.push(new THREE.Vector2(r, y));
  const legG = new THREE.LatheGeometry(pts, 12);
  projUV(legG);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const lx = tx + sx * (tw / 2 - 0.17);
    const lz = tz + sz * (td / 2 - 0.17);
    const leg = new THREE.Mesh(legG, M.woodDark);
    leg.position.set(lx, 0.06, lz);
    leg.castShadow = true;
    leg.receiveShadow = true;
    g.add(leg);
    cyl(0.062, 0.05, 0.05, brass, g, lx, 0.03, lz, 'y', 12);
  }
  // end stretchers (short sides only: keep the officers' feet visible)
  for (const sx of [-1, 1]) {
    const lx = tx + sx * (tw / 2 - 0.17);
    cyl(0.022, 0.022, td - 0.34, M.woodDark, g, lx, 0.24, tz, 'z', 10, { shadow: true });
    rbox(0.07, 0.07, 0.07, 0.02, M.woodMid, g, lx, 0.24, tz);
  }
  // apron panels
  for (const sz of [-1, 1]) for (const k of [-1, 1]) rbox(tw / 2 - 0.5, 0.1, 0.012, 0.005, M.wood, g, tx + k * (tw / 4 - 0.02), top - 0.19, tz + sz * (td / 2 - 0.108), { layer: 0 });
  // a hanging drawer on the front apron
  rbox(0.7, 0.12, 0.03, 0.01, M.wood, g, tx - 1.0, top - 0.19, tz + td / 2 - 0.098);
  cyl(0.014, 0.014, 0.02, brass, g, tx - 1.0, top - 0.19, tz + td / 2 - 0.075, 'z', 10);
  // contact shadow under the table
  shadowDecal(tw + 0.9, td + 0.9, root, tx, 0.014, tz, -PI / 2, 0, 0.5);
  return g;
}
function noiseBump(seed: number) {
  const t = drawTex(128, 128, (c, _b, r) => {
    c.fillStyle = '#808080';
    c.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 1500; i++) {
      c.fillStyle = r() > 0.5 ? '#a0a0a0' : '#606060';
      c.fillRect(r() * 128, r() * 128, 2, 2);
    }
  }, seed, false).map;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// ---------------------------------------------------------------- consoles
function consoleTex(seed: number, w: number, h: number, lit: boolean, hue: number) {
  const bg = '#233e9a';
  const t = drawTex(w, h, (c, _b, rr0) => {
    void rr0;
    c.fillStyle = lit ? '#000' : bg;
    c.fillRect(0, 0, w, h);
    if (!lit) {
      const g = c.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, 'rgba(255,255,255,0.14)');
      g.addColorStop(1, 'rgba(0,0,40,0.25)');
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);
      const rr = rng(seed + 1);
      for (let i = 0; i < 900; i++) {
        c.fillStyle = `rgba(${rr() > 0.5 ? '255,255,255' : '0,0,30'},${0.03 + rr() * 0.05})`;
        c.fillRect(rr() * w, rr() * h, 1 + rr() * 22, 1);
      }
    }
    const mw = 180; // one module, 0.5 m
    const cols = Math.floor(w / mw);
    const ox = (w - cols * mw) / 2;
    for (let m = 0; m < cols; m++) {
      const r = rng(seed * 101 + m * 7 + 3);
      const x0 = ox + m * mw;
      const cx = x0 + mw / 2;
      // module plate
      if (!lit) {
        c.fillStyle = shade(bg, 1 + (m % 2) * 0.1);
        c.fillRect(x0 + 5, 6, mw - 10, h - 12);
        bevelRect(c, null, x0 + 5, 6, mw - 10, h - 12, 3, 0.35, 0.4);
        for (const [rx, ry] of [[x0 + 12, 13], [x0 + mw - 12, 13], [x0 + 12, h - 13], [x0 + mw - 12, h - 13]]) rivet(c, null, rx, ry, 3.5, '#c8d4f0');
      }
      const kind = m % 3;
      // two round dials
      for (let j = 0; j < 2; j++) {
        const x = cx - 38 + j * 76;
        const y = 52;
        const a = Math.PI * 0.8 + r() * Math.PI * 1.4;
        if (!lit) {
          c.fillStyle = '#0c0c20';
          c.beginPath();
          c.arc(x, y, 31, 0, 7);
          c.fill();
          const gg = c.createLinearGradient(x - 30, y - 30, x + 30, y + 30);
          gg.addColorStop(0, '#9ab0e0');
          gg.addColorStop(1, '#3a4a8a');
          c.strokeStyle = gg;
          c.lineWidth = 3;
          c.beginPath();
          c.arc(x, y, 31, 0, 7);
          c.stroke();
          c.fillStyle = '#fff3d6';
          c.beginPath();
          c.arc(x, y, 25, 0, 7);
          c.fill();
          c.strokeStyle = '#2a2420';
          c.lineWidth = 1.6;
          for (let k = 0; k < 11; k++) {
            const aa = Math.PI * 0.8 + (k * Math.PI * 1.4) / 10;
            c.beginPath();
            c.moveTo(x + Math.cos(aa) * 17, y + Math.sin(aa) * 17);
            c.lineTo(x + Math.cos(aa) * 22.5, y + Math.sin(aa) * 22.5);
            c.stroke();
          }
          c.strokeStyle = '#d02a30';
          c.lineWidth = 6;
          c.beginPath();
          c.arc(x, y, 19.5, Math.PI * 0.8 + Math.PI * 1.4 * 0.78, Math.PI * 2.2);
          c.stroke();
          c.strokeStyle = '#1a1612';
          c.lineWidth = 2.6;
          c.beginPath();
          c.moveTo(x, y);
          c.lineTo(x + Math.cos(a) * 21, y + Math.sin(a) * 21);
          c.stroke();
          c.fillStyle = '#1a1612';
          c.beginPath();
          c.arc(x, y, 3.2, 0, 7);
          c.fill();
          const gl = c.createLinearGradient(x - 20, y - 22, x + 10, y + 10);
          gl.addColorStop(0, 'rgba(255,255,255,0.5)');
          gl.addColorStop(0.5, 'rgba(255,255,255,0)');
          c.fillStyle = gl;
          c.beginPath();
          c.arc(x, y, 25, 0, 7);
          c.fill();
        } else {
          const g = c.createRadialGradient(x, y, 2, x, y, 32);
          g.addColorStop(0, 'rgba(255,214,140,0.55)');
          g.addColorStop(0.75, 'rgba(255,214,140,0.35)');
          g.addColorStop(1, 'rgba(255,214,140,0)');
          c.fillStyle = g;
          c.beginPath();
          c.arc(x, y, 32, 0, 7);
          c.fill();
        }
      }
      // middle band: a CRT window, a bar-graph strip, or a label plate row
      const my = 100;
      if (kind === 0) {
        if (!lit) {
          c.fillStyle = '#06100a';
          c.fillRect(x0 + 18, my, mw - 36, 36);
          bevelRect(c, null, x0 + 18, my, mw - 36, 36, 3, 0.4, 0.5);
        } else {
          c.fillStyle = '#0a2a16';
          c.fillRect(x0 + 20, my + 2, mw - 40, 32);
          c.strokeStyle = 'rgba(100,255,150,0.9)';
          c.lineWidth = 2;
          c.beginPath();
          for (let x = 0; x <= mw - 44; x += 4) {
            const y = my + 18 + Math.sin(x * 0.18 + seed + m) * 8 + (r() - 0.5) * 4;
            if (x === 0) c.moveTo(x0 + 22, y);
            else c.lineTo(x0 + 22 + x, y);
          }
          c.stroke();
        }
      } else if (kind === 1) {
        const n = 12;
        const lvl = Math.floor(3 + r() * 8);
        for (let k = 0; k < n; k++) {
          const x = x0 + 20 + k * ((mw - 40) / n);
          const colr = k > 9 ? '#ff3a3a' : k > 6 ? '#ffc23a' : `hsl(${hue + 20},85%,58%)`;
          if (!lit) {
            c.fillStyle = k < lvl ? colr : '#101830';
            c.fillRect(x, my + 4, (mw - 40) / n - 3, 28);
            c.strokeStyle = '#0a0a20';
            c.lineWidth = 1.5;
            c.strokeRect(x, my + 4, (mw - 40) / n - 3, 28);
          } else if (k < lvl) {
            c.fillStyle = colr;
            c.globalAlpha = 0.85;
            c.fillRect(x - 1, my + 3, (mw - 40) / n - 1, 30);
            c.globalAlpha = 1;
          }
        }
      } else if (!lit) {
        for (let k = 0; k < 3; k++) {
          c.fillStyle = '#e8e0c8';
          c.fillRect(x0 + 18, my + k * 13, mw - 36, 10);
          lines(c, x0 + 22, my + k * 13 + 3, mw - 44, 1, 4, '#3a2a20', r, 0.7);
        }
      }
      // lamps: two rows of six
      for (let row = 0; row < 2; row++)
        for (let k = 0; k < 6; k++) {
          const x = cx - 55 + k * 22;
          const y = 158 + row * 24;
          const on = r() > 0.4;
          const colr = [`hsl(${hue},85%,58%)`, '#ff3a2a', '#ffb23a', '#5aff7a', '#fff6c0'][Math.floor(r() * 5)];
          if (!lit) {
            c.fillStyle = on ? colr : '#2a2a3a';
            c.beginPath();
            c.arc(x, y, 7.5, 0, 7);
            c.fill();
            c.strokeStyle = '#0e0c2a';
            c.lineWidth = 3;
            c.stroke();
            if (on) {
              c.fillStyle = 'rgba(255,255,255,0.6)';
              c.beginPath();
              c.arc(x - 2, y - 2, 2.2, 0, 7);
              c.fill();
            }
          } else if (on) {
            const g = c.createRadialGradient(x, y, 1, x, y, 15);
            g.addColorStop(0, colr);
            g.addColorStop(0.5, colr);
            g.addColorStop(1, 'rgba(0,0,0,0)');
            c.fillStyle = g;
            c.beginPath();
            c.arc(x, y, 15, 0, 7);
            c.fill();
          }
        }
      // toggles
      if (!lit) {
        for (let k = 0; k < 6; k++) {
          const x = cx - 55 + k * 22;
          c.fillStyle = '#0e1040';
          c.fillRect(x - 5, 204, 10, 14);
          c.fillStyle = '#e8ecff';
          c.fillRect(x - 2, 198 + (r() > 0.5 ? 0 : 10), 4, 13);
          c.fillStyle = '#ffb347';
          c.fillRect(x - 3, 196 + (r() > 0.5 ? 0 : 10), 6, 4);
        }
      }
    }
  }, seed, true).map;
  t.anisotropy = 8;
  return t;
}
function cabinetTex(seed: number, wm: number, hm: number, base: string) {
  const ppm = 300;
  const w = Math.round(wm * ppm);
  const h = Math.round(hm * ppm);
  const t = drawTex(w, h, (c, b, r) => {
    c.fillStyle = base;
    c.fillRect(0, 0, w, h);
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(255,255,255,0.12)');
    g.addColorStop(1, 'rgba(0,0,30,0.28)');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    speckle(c, w, h, r, 1200, 2, ['#ffffff', '#000a28'], 0.07);
    const nd = Math.max(2, Math.round(wm / 0.65));
    const dw = w / nd;
    for (let i = 0; i < nd; i++) {
      const x = i * dw;
      c.strokeStyle = 'rgba(0,8,50,0.6)';
      c.lineWidth = 4;
      c.strokeRect(x + 8, 10, dw - 16, h - 20);
      bevelRect(c, b, x + 14, 16, dw - 28, h - 32, 3, 0.25, 0.3);
      // louvres in the lower third
      for (let k = 0; k < 5; k++) {
        c.fillStyle = 'rgba(0,6,40,0.5)';
        c.fillRect(x + dw * 0.2, h * 0.68 + k * 14, dw * 0.6, 6);
        c.fillStyle = 'rgba(255,255,255,0.18)';
        c.fillRect(x + dw * 0.2, h * 0.68 + k * 14 + 6, dw * 0.6, 2);
        b.fillStyle = '#303030';
        b.fillRect(x + dw * 0.2, h * 0.68 + k * 14, dw * 0.6, 7);
      }
      // handle
      c.fillStyle = '#e8ecff';
      c.fillRect(x + dw - 36, h * 0.3, 8, 54);
      c.fillStyle = 'rgba(0,0,40,0.45)';
      c.fillRect(x + dw - 28, h * 0.3 + 2, 3, 54);
      // plate
      c.fillStyle = '#fff3d6';
      c.fillRect(x + dw * 0.3, h * 0.12, dw * 0.4, 22);
      c.fillStyle = '#1b2670';
      c.font = '700 15px Inter, sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('Ш-' + (10 + ((seed * 7 + i * 13) % 80)), x + dw / 2, h * 0.12 + 12);
      for (const [rx, ry] of [[x + 20, 24], [x + dw - 20, 24], [x + 20, h - 24], [x + dw - 20, h - 24]]) rivet(c, b, rx, ry, 4, '#c8d4f0');
    }
    scratches(c, w, h, r, 14, '#ffffff', 0.18, 50);
  }, seed, true).map;
  return t;
}

export function buildConsole(root: THREE.Group, M: Mats, screens: THREE.MeshStandardMaterial[], cx: number, cz: number, cw: number, ry: number, seed: number, hue: number) {
  const g = new THREE.Group();
  g.position.set(cx, 0, cz);
  g.rotation.y = ry;
  root.add(g);
  const Dp = 0.7;
  const H = 1.5;
  const sy = 0.86; // top of the vertical front
  const sl = 0.3; // how far the slope reaches back
  const shape = new THREE.Shape();
  shape.moveTo(-Dp / 2, 0.12);
  shape.lineTo(Dp / 2 - 0.02, 0.12);
  shape.lineTo(Dp / 2 - 0.02, sy);
  shape.lineTo(Dp / 2 - sl, H);
  shape.lineTo(-Dp / 2, H);
  shape.closePath();
  const eg = new THREE.ExtrudeGeometry(shape, { depth: cw - 0.03, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 1, curveSegments: 1 });
  eg.translate(0, 0, -(cw - 0.03) / 2);
  eg.rotateY(-PI / 2);
  projUV(eg);
  const body = new THREE.Mesh(eg, M.console_);
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);
  // plinth
  rbox(cw - 0.04, 0.12, Dp - 0.12, 0.02, M.black, g, 0, 0.06, -0.02);
  // lower fronts
  const cab = new THREE.MeshStandardMaterial({ map: cabinetTex(seed, cw - 0.06, sy - 0.14, '#4a68b8'), roughness: 0.5, metalness: 0.3 });
  quad(cw - 0.06, sy - 0.14, cab, g, 0, 0.14 + (sy - 0.14) / 2, Dp / 2 - 0.02 + 0.014);
  // the sloped panel with its dials and lamps
  const slopeLen = Math.hypot(sl, H - sy);
  const tilt = -Math.atan2(sl, H - sy); // normal leans up
  const pxw = Math.round(((cw - 0.1) * 360) / 180) * 180;
  const tex = consoleTex(seed, pxw, 256, false, hue);
  const emi = consoleTex(seed, pxw, 256, true, hue);
  const pm = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: emi, emissive: '#ffffff', emissiveIntensity: 1.7, roughness: 0.38, metalness: 0.15 });
  screens.push(pm);
  const sg = new THREE.Group();
  sg.position.set(Dp / 2 - 0.02 - sl / 2 + 0.012, (sy + H) / 2 + 0.006, 0);
  // slope plane faces outward and up: normal (nz, ny) = (cos, sin) of the slope
  const nAng = Math.atan2(H - sy, sl); // angle of the surface from horizontal
  void nAng;
  sg.rotation.x = tilt;
  g.add(sg);
  const pw = cw - 0.1;
  const ph = slopeLen - 0.08;
  const pn = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), pm);
  pn.position.z = 0.0;
  sg.add(pn);
  // bezel rails around the panel
  for (const s of [-1, 1]) {
    rbox(pw + 0.05, 0.035, 0.03, 0.01, M.navy, sg, 0, (s * (ph + 0.035)) / 2, 0.004);
    rbox(0.035, ph, 0.03, 0.01, M.navy, sg, (s * (pw + 0.035)) / 2, 0, 0.004);
  }
  // top: a few things sitting on the console
  const r = rng(seed + 9);
  const topX = (t: number) => (t - 0.5) * (cw - 0.3);
  // stack lights (red / amber / green)
  for (let i = 0; i < 2; i++) {
    const x = topX(0.15 + i * 0.7);
    cyl(0.03, 0.03, 0.04, M.black, g, x, H + 0.03, -0.18, 'y', 10);
    for (const [k, col] of [['#ff3a3a', 0], ['#ffc23a', 1], ['#5aff7a', 2]] as [string, number][]) {
      cyl(0.026, 0.026, 0.05, std(k, { emissive: k, ei: 1.1, rough: 0.3 }), g, x, H + 0.075 + col * 0.052, -0.18, 'y', 12, { layer: 1 });
    }
    cyl(0.028, 0.028, 0.012, M.black, g, x, H + 0.24, -0.18, 'y', 10);
  }
  // top trim: rounded cap rail
  rbox(cw - 0.02, 0.03, 0.04, 0.012, M.orange, g, 0, H + 0.012, -Dp / 2 + 0.022);
  void r;
  // a few cables out of the back wall
  shadowDecal(cw + 0.2, 0.5, g, 0, 0.012, Dp / 2 + 0.2, -PI / 2, 0, 0.4, 'edge').rotation.z = PI;
  return g;
}

// ---------------------------------------------------------------- wall dressing, doors, furniture
// ---------------------------------------------------------------- detail for the character-less flight shots (wall map, flag board)
/** a cable: a rubber tube along a smooth curve through the points */
function cable(parent: THREE.Object3D, pts: [number, number, number][], r: number, m: THREE.Material, shadow = false) {
  const curve = new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => V(x, y, z)));
  const o = new THREE.Mesh(new THREE.TubeGeometry(curve, Math.max(12, pts.length * 10), r, 6, false), m);
  o.castShadow = shadow;
  parent.add(o);
  return o;
}
/** a fading coloured gradient laid on the floor: the faint reflection of a lit wall thing in the glossy floor */
function floorReflection(parent: THREE.Object3D, w: number, d: number, x: number, z: number, ry: number, stops: [number, string][], alpha: number) {
  const W = 256, H = 128;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const x2 = c.getContext('2d')!;
  const gx = x2.createLinearGradient(0, 0, W, 0);
  for (const [t, col] of stops) gx.addColorStop(t, col);
  x2.fillStyle = gx;
  x2.fillRect(0, 0, W, H);
  x2.globalCompositeOperation = 'destination-in'; // fade away from the wall (top row = at the wall) and at the ends
  const gy = x2.createLinearGradient(0, 0, 0, H);
  gy.addColorStop(0, 'rgba(0,0,0,1)'); gy.addColorStop(1, 'rgba(0,0,0,0)');
  x2.fillStyle = gy;
  x2.fillRect(0, 0, W, H);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: alpha, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const o = quad(w, d, m, parent, x, 0.02, z, -PI / 2, 0, ry, false, { recv: false, layer: 1 });
  o.renderOrder = 2;
  return o;
}
export function buildFlightDetail(root: THREE.Group, M: Mats, D: Dims, mapY: number, mapW: number, mapH: number) {
  const { w, h, z0 } = D;
  const hw = w / 2;
  const hang = std('#161a3a', { rough: 0.55, metal: 0.1 });
  const bindM = [std('#e8363a', { rough: 0.7 }), std('#2a7fe0', { rough: 0.7 }), std('#f2c230', { rough: 0.7 }), std('#22b08a', { rough: 0.7 }), std('#f0e6cf', { rough: 0.8 })];

  // --- ceiling spots washing the wall map: a shaft each, with dust turning in it
  for (const sx of [-1.15, 1.15]) {
    cyl(0.07, 0.09, 0.14, M.navyDark, root, sx, h - 0.07, z0 + 0.75, 'y', 14);
    cyl(0.055, 0.055, 0.01, M.warmLamp, root, sx, h - 0.145, z0 + 0.75, 'y', 14, { layer: 1 });
    lightCone('#ffe2b0', 0.07, 0.05, 0.55, 2.6, root, sx, h - 1.45, z0 + 0.75);
    dustMotes(root, 55, sx, h - 1.5, z0 + 0.75, 0.35, 1.1, 0.35, 41 + sx, '#fff3d8', 0.018, 0.55);
  }
  // --- brass picture-rail with cables festooned along the top of the back wall, dropping behind the map to the consoles
  for (const sx of [-1, 1]) {
    cyl(0.01, 0.01, 0.18, M.brass, root, sx * 2.05, h - 0.09, z0 + 0.05, 'y', 8);
    const x0 = sx * 2.05;
    cable(root, [[x0, h - 0.16, z0 + 0.06], [x0 + sx * 0.3, h - 0.34, z0 + 0.07], [x0 + sx * 0.7, h - 0.4, z0 + 0.07], [x0 + sx * 1.1, h - 0.3, z0 + 0.07], [x0 + sx * 1.3, h - 0.9, z0 + 0.07], [x0 + sx * 1.34, 1.6, z0 + 0.1]], 0.014, hang);
    cable(root, [[x0 + sx * 0.05, h - 0.2, z0 + 0.06], [x0 + sx * 0.25, h - 0.46, z0 + 0.08], [x0 + sx * 0.5, h - 0.5, z0 + 0.08], [x0 + sx * 0.9, 2.0, z0 + 0.09], [x0 + sx * 1.0, 1.58, z0 + 0.1]], 0.009, M.rubber);
    for (const k of [0.3, 0.7, 1.1]) rbox(0.03, 0.05, 0.03, 0.008, M.chrome, root, x0 + sx * k, h - 0.34 - (k === 0.7 ? 0.06 : 0), z0 + 0.06, { layer: 1 });
  }
  // --- open shelves right of the wall map: a wood plank on brass brackets, binders, box files, rolled maps, a brass bell
  const shx = 2.95;
  for (const [sy, n] of [[1.95, 9], [2.45, 7]] as [number, number][]) {
    rbox(1.3, 0.035, 0.26, 0.01, M.wood, root, shx, sy, z0 + 0.15, { shadow: true });
    for (const bx of [-0.55, 0.55]) rbox(0.03, 0.2, 0.2, 0.008, M.brass, root, shx + bx, sy - 0.11, z0 + 0.12, { shadow: true });
    let x = shx - 0.58;
    const r = rng(60 + sy * 7);
    for (let i = 0; i < n; i++) {
      const bw = 0.04 + r() * 0.035, bh = 0.2 + r() * 0.1;
      rbox(bw, bh, 0.17, 0.006, bindM[Math.floor(r() * bindM.length)], root, x + bw / 2, sy + 0.0175 + bh / 2, z0 + 0.15, { shadow: true });
      x += bw + 0.004;
      if (x > shx + 0.35) break;
    }
    // rolled maps and a bell at the right end
    for (let i = 0; i < 3; i++) cyl(0.028, 0.028, 0.34, M.paper, root, shx + 0.42 + i * 0.058, sy + 0.2, z0 + 0.15, 'y', 12, { shadow: true });
    cyl(0.04, 0.04, 0.008, M.brass, root, shx + 0.5, sy + 0.0215, z0 + 0.15, 'y', 16);
  }
  rbox(0.2, 0.05, 0.06, 0.01, M.cream, root, shx - 0.62, 2.42, z0 + 0.12); // label tag

  // --- cables on the floor: from the back consoles, cable cover, round to the table's legs
  cable(root, [[1.0, 0.03, z0 + 0.9], [1.3, 0.016, -4.9], [1.9, 0.016, -4.2], [1.4, 0.016, -3.4], [0.9, 0.016, -2.55]], 0.016, M.black, true);
  cable(root, [[-1.0, 0.03, z0 + 0.9], [-1.4, 0.016, -4.8], [-2.1, 0.016, -4.0], [-1.7, 0.016, -3.0], [-1.55, 0.016, -2.45]], 0.013, M.rubber, true);
  cable(root, [[3.5, 0.03, -3.9], [3.0, 0.016, -3.6], [2.5, 0.016, -3.2], [2.2, 0.016, -2.55]], 0.012, M.black, true);
  shadowDecal(2.6, 0.3, root, 1.5, 0.0145, -4.4, -PI / 2, 0.5, 0.25);

  // --- floor reflections of the lit wall map and of the flag board in the glossy floor
  floorReflection(root, mapW * 0.95, 1.5, 0, z0 + 0.8, 0, [[0, '#ff4a50'], [0.35, '#d86080'], [0.6, '#f8e0c8'], [1, '#2a7fe0']], 0.2);
  floorReflection(root, 1.4, 1.1, -hw + 0.55, -2.0, PI / 2, [[0, '#ff6050'], [0.25, '#ffd040'], [0.5, '#2a7fe0'], [0.75, '#22b08a'], [1, '#ff4a60']], 0.18);

  // --- left wall under the flag board: a narrow steel ledge with a flag-stick cup, a brass plate, cables up to the tray
  const lx = -hw + 0.1;
  rbox(0.2, 0.03, 1.2, 0.008, M.steelGrey, root, lx, 1.4, -2.0, { shadow: true });
  for (const sz of [-0.5, 0.5]) rbox(0.04, 0.12, 0.03, 0.006, M.brass, root, -hw + 0.03, 1.34, -2.0 + sz, { shadow: true });
  plate('ФЛАГИ', 0.34, 0.08, '#e8b84a', '#3a2008', root, -hw + 0.012, 1.3, -1.35, PI / 2, 40, M);
  cyl(0.04, 0.034, 0.1, M.steelBlue, root, lx, 1.465, -2.4, 'y', 14, { shadow: true });
  for (let i = 0; i < 4; i++) cyl(0.004, 0.004, 0.2, M.chrome, root, lx + (i - 1.5) * 0.012, 1.58, -2.4 + (i % 2) * 0.01, 'y', 6);
  for (let i = 0; i < 3; i++) rbox(0.12, 0.012, 0.16, 0.004, M.paper, root, lx, 1.42 + i * 0.012, -1.75, { shadow: true });
  for (const sz of [-2.95, -1.05]) {
    cable(root, [[-hw + 0.04, 1.5, sz], [-hw + 0.05, 2.4, sz + 0.02], [-hw + 0.05, 3.2, sz - 0.02], [-hw + 0.09, h - 0.15, sz]], 0.013, hang);
    for (const y of [1.9, 2.6, 3.1]) rbox(0.03, 0.03, 0.05, 0.006, M.chrome, root, -hw + 0.05, y, sz, { layer: 1 });
  }
  // ceiling spot on the flag board, with dust
  cyl(0.07, 0.09, 0.14, M.navyDark, root, -hw + 0.8, h - 0.07, -2.0, 'y', 14);
  lightCone('#ffe2b0', 0.06, 0.05, 0.6, 2.8, root, -hw + 0.8, h - 1.5, -2.0);
  dustMotes(root, 55, -hw + 0.8, h - 1.5, -2.0, 0.4, 1.2, 0.5, 52, '#fff3d8', 0.018, 0.55);
  // loose floating dust across the whole room, catching the light (deterministic)
  dustMotes(root, 160, 0, 1.8, -2.5, 3.6, 1.4, 3.2, 53, '#fff6e0', 0.012, 0.35);
}

export function buildDressing(root: THREE.Group, D: Dims, M: Mats) {
  const { w, z0, z1 } = D;
  const hw = w / 2;
  const frame = std('#262e7a', { rough: 0.4, metal: 0.3 });
  const glassM = new THREE.MeshStandardMaterial({ color: '#cfe8ff', transparent: true, opacity: 0.12, roughness: 0.05, metalness: 0.0, depthWrite: false });

  // framed posters on the left wall (a plane in front of the wall, in a rounded frame)
  const posters: [number, number][] = [[-3.4, 1], [-0.6, 0], [0.65, 1]];
  posters.forEach(([z, k], i) => {
    const t = posterTexture(i + 1, k);
    const g = new THREE.Group();
    g.position.set(-hw, 2.0, z);
    g.rotation.y = PI / 2;
    root.add(g);
    rbox(0.9, 1.3, 0.04, 0.015, frame, g, 0, 0, 0.02);
    rbox(0.8, 1.2, 0.02, 0.006, M.cream, g, 0, 0, 0.042, { layer: 1 });
    quad(0.74, 1.1, new THREE.MeshStandardMaterial({ map: t, roughness: 0.55 }), g, 0, 0, 0.0535);
    quad(0.8, 1.2, glassM, g, 0, 0, 0.056, 0, 0, 0, false, { layer: 1, recv: false });
    shadowDecal(1.5, 1.9, g, 0.03, -0.04, 0.001, 0, 0, 0.3);
  });

  // the steel hatch door on the left wall near the front
  door(root, M, -hw, 3.4, PI / 2, 1.2, 2.3);
  // a big blast door in the middle of the front wall (for looks back)
  door(root, M, 0, z1, PI, 1.7, 2.4, true);

  // the wall clock on the back wall (Moscow time) and its plate
  clock(root, M, 3.0, 2.95, z0);
  plate('МОСКВА', 0.36, 0.09, '#1b2670', '#ffd36a', root, 3.0, 2.58, z0 + 0.012, 0, 44, M);
  plate('UTC+3', 0.2, 0.06, '#ffb347', '#1b2670', root, 3.0, 2.5, z0 + 0.012, 0, 40, M).position.y = 2.5;

  // a notice board (cork, pinned papers) on the back wall, left of the pillars
  noticeBoard(root, M, -3.62, 1.95, z0 + 0.02, 0, 0.78, 0.58, 61);
  noticeBoard(root, M, -hw + 0.02, 1.95, -5.15, PI / 2, 0.8, 0.6, 62);

  // vents and speakers
  ventGrille(root, M, 3.85, 2.05, z0 + 0.03, 0, 0.46, 0.46);
  ventGrille(root, M, hw - 0.03, 2.5, -0.7, -PI / 2, 0.55, 0.45);
  ventGrille(root, M, -hw + 0.03, 2.4, 1.9, PI / 2, 0.5, 0.4);
  horn(root, M, hw - 0.12, 2.35, 1.1, -PI / 2);
  horn(root, M, -3.8, 2.95, z0 + 0.12, 0, 0.7);
  horn(root, M, 3.55, 3.0, z0 + 0.12, 0, -0.4);

  // wall lamps (caged bulkheads) with their light on the wall
  for (const z of [-3.0, -0.4, 2.6]) {
    bulkhead(root, M, -hw + 0.04, 2.8, z, PI / 2, true);
    bulkhead(root, M, hw - 0.04, 2.55, z, -PI / 2, true);
  }
  bulkhead(root, M, -2.0, 2.55, z0 + 0.04, 0, false);
  bulkhead(root, M, 2.0, 2.55, z0 + 0.04, 0, false);

  // wall phone, fire extinguisher, a first-aid box, a framed order of the day
  wallPhone(root, M, -hw + 0.04, 1.55, -4.2, PI / 2);
  extinguisher(root, M, -hw + 0.08, 0.5, -5.55, PI / 2);
  rbox(0.34, 0.3, 0.08, 0.02, std('#ffffff', { rough: 0.5 }), root, hw - 0.06, 1.7, 4.6, { ry: -PI / 2 });
  rbox(0.2, 0.06, 0.012, 0.004, std('#ff3a3a', { rough: 0.5 }), root, hw - 0.1, 1.7, 4.6, { ry: -PI / 2, layer: 1 }).scale.set(1, 1, 1);

  // furniture: side desks under the lamp and the radar, chairs, cabinets, a bin, rolled maps
  sideDesk(root, M, -2.4, -3.2, 0.95, 0.8, 0);
  sideDesk(root, M, 2.5, -3.3, 1.1, 0.8, 0);
  // clutter on the side desks (clear of the lamp base at -2.35 and the radar at 2.45)
  thermos(root, M, -2.72, 0.92, -3.46);
  ashtray(root, M, -2.7, 0.92, -2.98);
  stack(root, M, -2.1, 0.92, -3.0, 0.28, 0.2, 5, 91);
  stack(root, M, 2.95, 0.92, -3.55, 0.3, 0.22, 4, 92, '#2e6bd8');
  binder(root, M, 3.0, 0.92, -3.12, 93);
  phoneBeige(root, M, 2.05, 0.92, -3.55, 0.3);
  chair(root, M, 3.3, -4.15, -2.7);
  chair(root, M, -3.55, 0.1, 1.0);
  chair(root, M, 3.5, 4.0, 0.2);
  cabinets(root, M, -hw + 0.3, 5.15, PI / 2);
  cabinets(root, M, hw - 0.3, -5.5, -PI / 2, 2);
  bin(root, M, -1.9, -4.1, 0.2);
  bin(root, M, 3.5, 0.9, 0.0);
  const rolled = std('#fff0c0', { rough: 0.85 });
  for (const [x, z, s] of [[-3.6, -3.7, 0.5], [-3.45, -3.55, 0.4]]) cyl(0.05, 0.05, 0.9 * s * 2, rolled, root, x, 0.42, z, 'y', 10, { rx: 0.1 });
  // crates (the back-left corner)
  const crate = M.woodMid;
  rbox(0.7, 0.5, 0.5, 0.025, crate, root, -3.55, 0.25, -2.9, { ry: 0.2, shadow: true });
  rbox(0.55, 0.4, 0.45, 0.025, crate, root, -3.5, 0.7, -2.9, { ry: -0.15, shadow: true });
  for (const [x, z, ry, y] of [[-3.55, -2.9, 0.2, 0.25], [-3.5, -2.9, -0.15, 0.7]] as number[][]) {
    const bandM = M.navyDark;
    rbox(0.72, 0.04, 0.52, 0.01, bandM, root, x, y + (y > 0.5 ? -0.12 : 0.12), z, { ry });
  }
  void z0;
}

function posterTexture(seed: number, kind: number) {
  return drawTex(256, 384, (c, _b, r) => {
    c.fillStyle = kind ? '#c8382c' : '#f6e2a6';
    c.fillRect(0, 0, 256, 384);
    if (kind === 1) {
      c.fillStyle = '#f0d27a';
      c.beginPath();
      c.arc(128, 120, 64, 0, 7);
      c.fill();
      c.strokeStyle = '#f0d27a';
      c.lineWidth = 8;
      for (let i = 0; i < 16; i++) {
        const a = (i * PI) / 8;
        c.beginPath();
        c.moveTo(128 + Math.cos(a) * 76, 120 + Math.sin(a) * 76);
        c.lineTo(128 + Math.cos(a) * 104, 120 + Math.sin(a) * 104);
        c.stroke();
      }
      c.fillStyle = '#1a1450';
      c.beginPath();
      c.moveTo(70, 384);
      c.lineTo(86, 250);
      c.quadraticCurveTo(128, 196, 170, 250);
      c.lineTo(186, 384);
      c.closePath();
      c.fill();
      c.beginPath();
      c.arc(128, 214, 28, 0, 7);
      c.fill();
    } else {
      c.fillStyle = '#c8382c';
      c.fillRect(0, 300, 256, 84);
      c.strokeStyle = '#1a1450';
      c.lineWidth = 10;
      c.beginPath();
      c.arc(128, 140, 60, 0, 7);
      c.stroke();
      for (let i = 0; i < 12; i++) {
        const a = (i * PI) / 6;
        c.fillStyle = '#1a1450';
        c.save();
        c.translate(128 + Math.cos(a) * 70, 140 + Math.sin(a) * 70);
        c.rotate(a);
        c.fillRect(-6, -10, 12, 20);
        c.restore();
      }
      c.fillStyle = '#c8382c';
      c.beginPath();
      c.arc(128, 140, 28, 0, 7);
      c.fill();
    }
    for (let i = 0; i < 260; i++) {
      c.fillStyle = `rgba(30,20,10,${0.03 + r() * 0.06})`;
      c.fillRect(r() * 256, r() * 384, 1 + r() * 14, 1 + r() * 3);
    }
    void seed;
  }, seed).map;
}

function door(root: THREE.Group, M: Mats, x: number, z: number, ry: number, dw: number, dh: number, wheel = true) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = ry;
  root.add(g);
  const hz = texMat(hazardTex('#ffb42e', '#1b2670'), { rough: 0.5, metal: 0.2 });
  // frame
  rbox(0.14, dh + 0.14, dw + 0.3, 0.03, M.navy, g, 0.07, (dh + 0.14) / 2, 0, { shadow: true });
  rbox(0.05, dh + 0.3, 0.1, 0.02, hz, g, 0.12, (dh + 0.3) / 2 - 0.08, -dw / 2 - 0.12, { layer: 0 });
  rbox(0.05, dh + 0.3, 0.1, 0.02, hz, g, 0.12, (dh + 0.3) / 2 - 0.08, dw / 2 + 0.12, { layer: 0 });
  // leaf (steel, riveted panel)
  const leafTex = texSet(512, 512, 1.2, 1.2, (c, b, r) => {
    c.fillStyle = '#8aa6d6';
    c.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 300; i++) {
      c.fillStyle = r() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,10,50,0.07)';
      c.fillRect(r() * 512, r() * 512, 20 + r() * 200, 1);
    }
    bevelRect(c, b, 24, 24, 464, 464, 4, 0.4, 0.4);
    for (let i = 0; i < 9; i++) for (const p of [14, 498]) { rivet(c, b, 24 + i * 58, p, 4.5, '#d6e2ff'); rivet(c, b, p, 24 + i * 58, 4.5, '#d6e2ff'); }
    blotches(c, 512, 512, r, 8, 50, 140, ['#2a3a7a', '#ffffff'], 0.08);
    scratches(c, 512, 512, r, 30, '#ffffff', 0.2, 60);
  }, 77);
  const leaf = texMat(leafTex, { rough: 0.4, metal: 0.45 });
  rbox(0.09, dh, dw, 0.025, leaf, g, 0.17, dh / 2, 0, { shadow: true });
  // hinges
  for (const y of [0.35, dh / 2, dh - 0.35]) cyl(0.035, 0.035, 0.16, M.chrome, g, 0.17, y, -dw / 2 - 0.02, 'y', 10);
  // porthole and wheel
  if (wheel) {
    const py = dh * 0.64;
    torus(0.13, 0.026, M.brass, g, 0.23, py, dw * 0.22, 'x');
    cyl(0.12, 0.12, 0.02, std('#7ff0ff', { emissive: '#3ac8ff', ei: 0.5, rough: 0.1 }), g, 0.222, py, dw * 0.22, 'x', 18, { layer: 1 });
    // handwheel with spokes
    const wy = dh * 0.46;
    const wz = -dw * 0.2;
    cyl(0.05, 0.05, 0.05, M.chrome, g, 0.25, wy, wz, 'x', 12);
    torus(0.15, 0.02, M.red, g, 0.28, wy, wz, 'x');
    for (let i = 0; i < 3; i++) {
      const sp = new THREE.Group();
      sp.position.set(0.28, wy, wz);
      sp.rotation.x = (i * PI) / 3;
      g.add(sp);
      cyl(0.012, 0.012, 0.3, M.chrome, sp, 0, 0, 0, 'y', 6);
    }
    // lock bolts on the free edge
    for (let i = 0; i < 3; i++) cyl(0.025, 0.025, 0.07, M.chrome, g, 0.22, dh * 0.3 + i * 0.4, dw / 2 - 0.02, 'y', 8, { layer: 1 });
  }
  plate('ВЫХОД', 0.5, 0.14, '#18c9a8', '#0e1450', g, 0.15, dh + 0.3, 0, PI / 2, 60, M);
  // light spill from the doorway threshold and floor strip
  rbox(0.5, 0.012, dw + 0.4, 0.004, M.steelGrey, g, 0.2, 0.006, 0);
  return g;
}

function clock(root: THREE.Group, M: Mats, x: number, y: number, z: number) {
  const g = new THREE.Group();
  g.position.set(x, y, z + 0.02);
  root.add(g);
  const face = drawTex(512, 512, (c) => {
    c.fillStyle = '#fff6e0';
    c.beginPath();
    c.arc(256, 256, 250, 0, 7);
    c.fill();
    for (let i = 0; i < 60; i++) {
      const a = (i * PI) / 30 - PI / 2;
      const big = i % 5 === 0;
      c.strokeStyle = '#1a1630';
      c.lineWidth = big ? 10 : 3;
      c.beginPath();
      c.moveTo(256 + Math.cos(a) * (big ? 190 : 214), 256 + Math.sin(a) * (big ? 190 : 214));
      c.lineTo(256 + Math.cos(a) * 232, 256 + Math.sin(a) * 232);
      c.stroke();
    }
    c.fillStyle = '#1a1630';
    c.font = '700 56px Inter, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    for (let i = 1; i <= 12; i++) {
      const a = (i * PI) / 6 - PI / 2;
      c.fillText(String(i), 256 + Math.cos(a) * 152, 256 + Math.sin(a) * 152 + 3);
    }
    // hands: 04:12
    const hand = (ang: number, len: number, wd: number, col: string) => {
      c.strokeStyle = col;
      c.lineWidth = wd;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(256 - Math.cos(ang) * 28, 256 - Math.sin(ang) * 28);
      c.lineTo(256 + Math.cos(ang) * len, 256 + Math.sin(ang) * len);
      c.stroke();
    };
    hand(((4 + 12 / 60) / 12) * 2 * PI - PI / 2, 108, 18, '#1a1630');
    hand((12 / 60) * 2 * PI - PI / 2, 168, 12, '#1a1630');
    hand((41 / 60) * 2 * PI - PI / 2, 190, 4, '#d02a30');
    c.fillStyle = '#d02a30';
    c.beginPath();
    c.arc(256, 256, 12, 0, 7);
    c.fill();
    const gl = c.createLinearGradient(60, 40, 400, 400);
    gl.addColorStop(0, 'rgba(255,255,255,0.35)');
    gl.addColorStop(0.4, 'rgba(255,255,255,0)');
    c.fillStyle = gl;
    c.beginPath();
    c.arc(256, 256, 250, 0, 7);
    c.fill();
  }, 5).map;
  cyl(0.27, 0.27, 0.06, M.navy, g, 0, 0, 0.03, 'z', 28, { shadow: true });
  torus(0.26, 0.026, M.brass, g, 0, 0, 0.068, 'z');
  const f = new THREE.Mesh(new THREE.CircleGeometry(0.245, 32), std('#ffffff', { map: face, rough: 0.3 }));
  f.position.z = 0.062;
  g.add(f);
  shadowDecal(0.8, 0.8, g, 0.03, -0.04, -0.015, 0, 0, 0.35);
}

function noticeBoard(root: THREE.Group, M: Mats, x: number, y: number, z: number, ry: number, bw: number, bh: number, seed: number) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = ry;
  root.add(g);
  const cork = drawTex(256, 192, (c, _b, r) => {
    c.fillStyle = '#d9954a';
    c.fillRect(0, 0, 256, 192);
    for (let i = 0; i < 1500; i++) {
      c.fillStyle = r() > 0.5 ? 'rgba(255,220,150,0.35)' : 'rgba(110,50,10,0.3)';
      c.fillRect(r() * 256, r() * 192, 2 + r() * 3, 2 + r() * 3);
    }
  }, seed, true);
  rbox(bw + 0.08, bh + 0.08, 0.04, 0.012, M.woodDark, g, 0, 0, 0.02);
  quad(bw, bh, new THREE.MeshStandardMaterial({ map: cork.map, bumpMap: cork.bump, bumpScale: 1.5, roughness: 0.9 }), g, 0, 0, 0.042);
  const r = rng(seed);
  const cols = ['#fff6e0', '#f7e7a8', '#cfe8ff', '#ffd2d2'];
  for (let i = 0; i < 6; i++) {
    const pw = 0.14 + r() * 0.1;
    const ph = pw * (1.2 + r() * 0.2);
    const px = (-bw / 2 + 0.12 + (i % 3) * (bw / 3)) + (r() - 0.5) * 0.04;
    const py = (i < 3 ? 0.1 : -0.12) * (bh / 0.6) + (r() - 0.5) * 0.03;
    const tex = drawTex(64, 80, (c, _b, rr) => {
      c.fillStyle = cols[Math.floor(rr() * cols.length)];
      c.fillRect(0, 0, 64, 80);
      c.fillStyle = 'rgba(30,20,60,0.5)';
      for (let k = 0; k < 7; k++) c.fillRect(6, 10 + k * 9, 30 + rr() * 26, 3);
      c.fillStyle = '#c8382c';
      c.fillRect(6, 4, 18, 4);
    }, seed * 10 + i, true).map;
    quad(pw, ph, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 }), g, px, py, 0.046 + i * 0.0005, 0, 0, (r() - 0.5) * 0.14);
    cyl(0.008, 0.008, 0.012, std('#ff4a52', { rough: 0.3 }), g, px, py + ph / 2 - 0.02, 0.054, 'z', 6, { layer: 1 });
  }
}

function horn(root: THREE.Group, M: Mats, x: number, y: number, z: number, ry: number, tilt = 0) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = ry;
  g.rotation.x = tilt * 0.4;
  root.add(g);
  rbox(0.16, 0.16, 0.12, 0.03, M.navyDark, g, 0, 0, 0.0);
  const cone = cyl(0.06, 0.2, 0.28, M.steelGrey, g, 0, 0, 0.2, 'z', 20, { shadow: true });
  cone.rotation.x = -PI / 2;
  cyl(0.19, 0.19, 0.01, M.black, g, 0, 0, 0.335, 'z', 20, { layer: 1 });
  torus(0.2, 0.012, M.chrome, g, 0, 0, 0.338, 'z');
}
function wallPhone(root: THREE.Group, M: Mats, x: number, y: number, z: number, ry: number) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = ry;
  root.add(g);
  const bm = std('#e8e0c8', { rough: 0.4 });
  rbox(0.2, 0.3, 0.07, 0.025, bm, g, 0, 0, 0.035);
  cyl(0.055, 0.055, 0.015, M.black, g, 0, -0.02, 0.078, 'z', 18);
  cyl(0.04, 0.04, 0.012, bm, g, 0, -0.02, 0.086, 'z', 18);
  rbox(0.04, 0.2, 0.04, 0.015, bm, g, -0.12, 0.05, 0.07);
  rbox(0.07, 0.04, 0.05, 0.015, bm, g, -0.12, 0.17, 0.07);
  rbox(0.07, 0.04, 0.05, 0.015, bm, g, -0.12, -0.07, 0.07);
}
function extinguisher(root: THREE.Group, M: Mats, x: number, y: number, z: number, ry: number) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = ry;
  root.add(g);
  cyl(0.065, 0.065, 0.46, M.red, g, 0, 0.23, 0.08, 'y', 16, { shadow: true });
  cyl(0.04, 0.065, 0.06, M.red, g, 0, 0.49, 0.08, 'y', 16);
  cyl(0.03, 0.03, 0.05, M.black, g, 0, 0.54, 0.08, 'y', 10);
  rbox(0.09, 0.025, 0.03, 0.01, M.black, g, 0.04, 0.58, 0.08);
  cyl(0.012, 0.012, 0.14, M.black, g, 0.07, 0.4, 0.1, 'y', 6);
  rbox(0.08, 0.05, 0.005, 0.002, M.cream, g, 0, 0.3, 0.148, { layer: 1 });
  rbox(0.16, 0.025, 0.015, 0.008, M.black, g, 0, 0.36, 0.0);
}
function sideDesk(root: THREE.Group, M: Mats, x: number, z: number, dw: number, dd: number, ry: number) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = ry;
  root.add(g);
  const top = 0.92;
  rbox(dw, 0.045, dd, 0.015, M.wood, g, 0, top - 0.0225, 0, { seg: 1, shadow: true });
  rbox(dw - 0.04, 0.05, dd - 0.04, 0.012, M.woodDark, g, 0, top - 0.07, 0, { shadow: true });
  // two pedestals with drawers and a modesty panel
  for (const s of [-1, 1]) {
    const px = s * (dw / 2 - 0.2);
    rbox(0.36, 0.78, dd - 0.08, 0.02, M.woodMid, g, px, 0.4, 0, { shadow: true });
    for (let i = 0; i < 3; i++) {
      rbox(0.3, 0.2, 0.02, 0.008, M.wood, g, px, 0.1 + 0.15 + i * 0.24, dd / 2 - 0.03, { layer: 0 });
      rbox(0.1, 0.014, 0.02, 0.006, M.brass, g, px, 0.1 + 0.19 + i * 0.24, dd / 2 - 0.012, { layer: 1 });
    }
  }
  rbox(dw - 0.7, 0.5, 0.02, 0.008, M.woodDark, g, 0, 0.5, -dd / 2 + 0.05);
  shadowDecal(dw + 0.5, dd + 0.5, root, x, 0.0135, z, -PI / 2, 0, 0.45);
}
function thermos(root: THREE.Group, M: Mats, x: number, y: number, z: number) {
  cyl(0.045, 0.045, 0.28, std('#2ec4b6', { rough: 0.3, metal: 0.4 }), root, x, y + 0.14, z, 'y', 14, { shadow: true });
  cyl(0.047, 0.047, 0.06, M.orange, root, x, y + 0.31, z, 'y', 14);
  cyl(0.048, 0.048, 0.012, M.chrome, root, x, y + 0.012, z, 'y', 14);
  rbox(0.02, 0.1, 0.012, 0.004, M.black, root, x + 0.055, y + 0.2, z, { layer: 1 });
}
function ashtray(root: THREE.Group, M: Mats, x: number, y: number, z: number) {
  cyl(0.075, 0.065, 0.02, std('#ffffff', { rough: 0.2 }), root, x, y + 0.01, z, 'y', 18);
  cyl(0.058, 0.058, 0.004, M.black, root, x, y + 0.021, z, 'y', 16, { layer: 1 });
  for (const [dx, dz, a] of [[-0.02, 0.0, 0.5], [0.02, 0.02, -0.8]]) cyl(0.004, 0.004, 0.045, M.cream, root, x + dx, y + 0.03, z + dz, 'x', 6, { rz: a, layer: 1 });
  // smoke curl: a pale tapered cylinder
  cyl(0.003, 0.012, 0.12, std('#cfd6ff', { rough: 1 }), root, x - 0.02, y + 0.1, z, 'y', 6, { layer: 1 }).material = new THREE.MeshBasicMaterial({ color: '#cfd6ff', transparent: true, opacity: 0.25, depthWrite: false });
}
function stack(root: THREE.Group, M: Mats, x: number, y: number, z: number, pw: number, ph: number, n: number, seed: number, cover = '#fff6e0') {
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    const m = std(i === n - 1 ? cover : ['#fff6e0', '#f7efd6', '#fffaf0'][i % 3], { rough: 0.85 });
    rbox(pw, 0.006, ph, 0.002, m, root, x + (r() - 0.5) * 0.02, y + 0.004 + i * 0.0065, z + (r() - 0.5) * 0.02, { ry: (r() - 0.5) * 0.3, shadow: false });
  }
  // text lines on the top sheet
  const tex = drawTex(64, 48, (c, _b, rr) => {
    c.fillStyle = cover === '#fff6e0' ? '#fff6e0' : cover;
    c.fillRect(0, 0, 64, 48);
    c.fillStyle = 'rgba(30,20,60,0.6)';
    for (let k = 0; k < 6; k++) c.fillRect(5, 6 + k * 6, 20 + rr() * 34, 2);
    c.fillStyle = '#c8382c';
    c.fillRect(5, 3, 14, 2);
  }, seed, true).map;
  quad(pw, ph, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 }), root, x, y + 0.004 + n * 0.0065 + 0.001, z, -PI / 2, 0, 0.1, false, { layer: 1 });
}
function binder(root: THREE.Group, M: Mats, x: number, y: number, z: number, seed: number) {
  const cols = ['#2e6bd8', '#e8363a', '#18c9a8'];
  for (let i = 0; i < 3; i++) {
    rbox(0.24, 0.035, 0.32, 0.008, std(cols[i], { rough: 0.5 }), root, x, y + 0.0175 + i * 0.037, z, { ry: (i - 1) * 0.12 + seed * 0, shadow: true });
    rbox(0.018, 0.034, 0.3, 0.004, M.cream, root, x - 0.115, y + 0.0175 + i * 0.037, z, { ry: (i - 1) * 0.12, layer: 1 });
  }
}
function phoneBeige(root: THREE.Group, M: Mats, x: number, y: number, z: number, ry: number) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = ry;
  root.add(g);
  const bm = std('#1b2670', { rough: 0.3, metal: 0.1 });
  rbox(0.2, 0.06, 0.18, 0.03, bm, g, 0, 0.03, 0, { seg: 2, shadow: true });
  cyl(0.055, 0.055, 0.01, M.cream, g, 0, 0.066, 0.01, 'y', 18);
  const hs = rbox(0.22, 0.032, 0.05, 0.016, bm, g, 0, 0.085, -0.04, { seg: 2 });
  void hs;
}
function chair(root: THREE.Group, M: Mats, x: number, z: number, ry: number) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = ry;
  root.add(g);
  rbox(0.42, 0.04, 0.42, 0.014, M.wood, g, 0, 0.46, 0, { shadow: true });
  rbox(0.38, 0.045, 0.38, 0.02, M.fabric, g, 0, 0.5, 0, { shadow: true });
  rbox(0.34, 0.16, 0.03, 0.014, M.fabric, g, 0, 0.78, -0.18, { shadow: true });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl(0.018, 0.014, 0.44, M.woodDark, g, sx * 0.18, 0.22, sz * 0.18, 'y', 8, { shadow: true });
  rbox(0.4, 0.2, 0.025, 0.01, M.wood, g, 0, 0.78, -0.2, { shadow: true });
  for (const sx of [-1, 1]) cyl(0.014, 0.014, 0.34, M.woodDark, g, sx * 0.18, 0.64, -0.2, 'y', 8);
  rbox(0.34, 0.03, 0.02, 0.008, M.woodDark, g, 0, 0.62, -0.2);
  shadowDecal(0.8, 0.8, root, x, 0.0135, z, -PI / 2, 0, 0.4);
}
function cabinets(root: THREE.Group, M: Mats, x: number, z: number, ry: number, n = 2) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = ry;
  root.add(g);
  const cm = std('#7d8fb8', { rough: 0.45, metal: 0.45 });
  for (let i = 0; i < n; i++) {
    const cz = i * 0.5;
    rbox(0.46, 1.3, 0.55, 0.02, cm, g, 0, 0.65, cz, { shadow: true });
    for (let k = 0; k < 3; k++) {
      rbox(0.02, 0.36, 0.46, 0.008, M.steelBlue, g, 0.235, 0.22 + k * 0.4, cz, { layer: 0 });
      rbox(0.02, 0.025, 0.14, 0.008, M.chrome, g, 0.255, 0.3 + k * 0.4, cz, { layer: 1 });
      rbox(0.012, 0.05, 0.1, 0.004, M.cream, g, 0.246, 0.38 + k * 0.4, cz, { layer: 1 });
    }
  }
  // a pot plant and an ashtray stand on top
  cyl(0.08, 0.06, 0.12, M.orangeDeep, g, 0, 1.36, 0, 'y', 12);
  for (let i = 0; i < 6; i++) {
    const a = (i * PI) / 3;
    const l = rbox(0.03, 0.2, 0.015, 0.006, std('#3fd37a', { rough: 0.5 }), g, Math.cos(a) * 0.05, 1.5, Math.sin(a) * 0.05, { layer: 1 });
    l.rotation.set(Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5);
  }
}
function bin(root: THREE.Group, M: Mats, x: number, z: number, ry: number) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = ry;
  root.add(g);
  cyl(0.16, 0.13, 0.36, std('#6a7fc0', { rough: 0.4, metal: 0.6 }), g, 0, 0.18, 0, 'y', 16, { shadow: true });
  torus(0.16, 0.012, M.chrome, g, 0, 0.36, 0, 'y');
  for (let i = 0; i < 3; i++) {
    const p = new THREE.Mesh(new THREE.IcosahedronGeometry(0.06, 0), std('#fff6e0', { rough: 0.9 }));
    p.position.set((i - 1) * 0.06, 0.4 + (i % 2) * 0.03, (i % 2) * 0.03);
    p.rotation.set(i, i * 2, 0);
    g.add(p);
  }
  shadowDecal(0.6, 0.6, root, x, 0.0135, z, -PI / 2, 0, 0.4);
}

// ---------------------------------------------------------------- practical lamps: pendant and the red alert beacon
export function buildPendant(root: THREE.Group, M: Mats, p: THREE.Vector3, h: number) {
  const g = new THREE.Group();
  g.position.copy(p);
  root.add(g);
  const len = h - p.y;
  cyl(0.006, 0.006, len - 0.05, M.black, g, 0, len / 2 + 0.05, 0, 'y', 6);
  cyl(0.07, 0.07, 0.025, M.navyDark, root, p.x, h - 0.0125, p.z, 'y', 14);
  rbox(0.07, 0.1, 0.07, 0.02, M.chrome, g, 0, 0.16, 0);
  // dome shade: lathe
  const prof: [number, number][] = [[0.05, 0.17], [0.09, 0.15], [0.16, 0.115], [0.25, 0.04], [0.33, -0.05], [0.37, -0.12], [0.385, -0.13]];
  const pts = prof.map(([r, y]) => new THREE.Vector2(r, y));
  const outer = new THREE.Mesh(new THREE.LatheGeometry(pts, 36), new THREE.MeshStandardMaterial({ color: '#ffe9c2', roughness: 0.32, metalness: 0.25, side: THREE.DoubleSide }));
  outer.castShadow = false;
  g.add(outer);
  torus(0.385, 0.012, M.brass, g, 0, -0.13, 0, 'y');
  // glowing inside: the film's pendantShade material, plus a constant warm inner cone
  const pendantShade = new THREE.MeshStandardMaterial({ color: '#fff0cf', emissive: '#ffd890', emissiveIntensity: 2.2, roughness: 0.3 });
  // the glowing underside: a warm core falling to amber at the rim (a flat near-white disc used to bloom into a white smear in wides)
  const innerTex = radialTex([[0, '#ffe3a0'], [0.5, '#ffc870'], [0.85, '#f09a3c'], [1, '#c8702a']], 128);
  const inner = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.37, 0.002, 28), new THREE.MeshBasicMaterial({ color: '#ffffff', map: innerTex, fog: false }));
  inner.position.y = -0.126;
  inner.layers.set(1);
  g.add(inner);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.07, 16, 12), pendantShade);
  bulb.position.y = -0.06;
  g.add(bulb);
  // volumetric haze and dust below it, a warm pool on the rug
  lightCone('#ffd9a0', 0.12, 0.34, 1.35, 2.05, root, p.x, p.y - 1.1, p.z);
  glowDecal(3.4, 3.4, '#ffc880', 0.10, root, p.x, 0.03, p.z, -PI / 2, 0);
  glowDecal(1.6, 1.0, '#ffd9a0', 0.12, root, p.x, TABLE_TOP + 0.003, p.z, -PI / 2, 0);
  dustMotes(root, 110, p.x, p.y - 1.0, p.z, 1.2, 0.9, 1.2, 7, '#fff0d0', 0.016, 0.45);
  return { pendantShade };
}
const TABLE_TOP = 0.92;

export function buildAlertLamp(root: THREE.Group, M: Mats, x: number, y: number, z: number) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = -PI / 2;
  root.add(g);
  rbox(0.3, 0.3, 0.05, 0.02, M.navyDark, g, 0, 0, 0.025);
  const alertBulb = new THREE.MeshStandardMaterial({ color: '#7a1410', emissive: '#ff2418', emissiveIntensity: 0, roughness: 0.25 });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.11, 18, 12, 0, PI * 2, 0, PI / 2), alertBulb);
  dome.rotation.x = PI / 2;
  dome.position.z = 0.05;
  g.add(dome);
  for (let i = 0; i < 4; i++) {
    const a = (i * PI) / 2 + PI / 4;
    cyl(0.006, 0.006, 0.16, M.chrome, g, Math.cos(a) * 0.12, Math.sin(a) * 0.12, 0.1, 'z', 6, { layer: 1 });
  }
  torus(0.12, 0.012, M.chrome, g, 0, 0, 0.05, 'z');
  torus(0.12, 0.012, M.chrome, g, 0, 0, 0.17, 'z');
  plate('ТРЕВОГА', 0.4, 0.1, '#ff4a52', '#fff6e0', g, 0, -0.26, 0.012, 0, 44, M);
  return { alertBulb };
}

// ---------------------------------------------------------------- the light rig (cheap: two unshadowed directionals)
export function buildRig(scene: THREE.Scene, root: THREE.Group, D: Dims) {
  // side rims: cool teal from the right, magenta from the left, raking the set (they light the walls, the table edges, the pillars)
  const rimR = new THREE.DirectionalLight('#52d6ff', 0.55);
  rimR.position.set(12, 4, -2);
  rimR.target.position.set(0, 1.5, -1);
  const rimL = new THREE.DirectionalLight('#ff5ab8', 0.5);
  rimL.position.set(-12, 4, -2);
  rimL.target.position.set(0, 1.5, -1);
  scene.add(rimR, rimR.target, rimL, rimL.target);
  // a back rim: a violet kick from behind the officers onto the table's far edge and consoles
  const back = new THREE.DirectionalLight('#9a6aff', 0.35);
  back.position.set(0, 2.5, -14);
  back.target.position.set(0, 1, 0);
  scene.add(back, back.target);
  // spill pools: the sign on the back wall, the console banks, the desk lamps
  glowDecal(4.8, 2.0, '#ff9a3a', 0.15, root, 0, 3.0, D.z0 + 0.015, 0, 0);
  glowDecal(3.4, 1.6, '#4a8cff', 0.28, root, -1.6, 1.5, D.z0 + 0.82, -PI / 2, 0);
  glowDecal(4.0, 1.6, '#4acfff', 0.28, root, 1.9, 1.5, D.z0 + 0.82, -PI / 2, 0);
  glowDecal(1.8, 1.8, '#ffb35a', 0.12, root, -2.35, 0.93, -3.2, -PI / 2, 0);
  glowDecal(1.8, 1.8, '#5aff90', 0.12, root, 2.45, 0.93, -3.3, -PI / 2, 0);
  // haze: faint planes of light hanging in the back of the room
  dustMotes(root, 40, 0, 1.6, -3.6, 3.4, 1.4, 1.8, 19, '#bfe0ff', 0.014, 0.3);
}
