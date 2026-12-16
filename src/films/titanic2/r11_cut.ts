// R11 cutaway: the explainer is a PHYSICAL scale model of the liner's hull on a workshop table (not a floating diagram):
// the bulkheads are steel plates standing on a wooden deck with the compartment numbers stencilled on it, the flooding is water in the compartments,
// the "ice cube tray" is a real plastic ice cube tray with 16 cubes lying next to the model, the iceberg is a lump of ice, the padlock hangs on the door.
// No floating text, no flat colour blocks, no flash slabs, no starburst.
import * as THREE from 'three';
import { Film, OFF, Shot } from './film_scratch';
import { C_API } from './parts/partC';
import { V } from '../../engine/kit/interiors';
import { box, cyl, mat, sph, tor } from '../titanic/kit';
import { cellZ, CELL_L, NCELL } from '../titanic/sets2';
import { DOOR_HIT } from './parts/partC';
import { T } from '../titanic/times';
import { makeRig, Seg, P } from './r11_motion';
import { lag } from '../../engine/kit/motion';

type N3 = [number, number, number];
const DH = 1.22, PIV = 1.25, DZ = -CELL_L / 2 + 0.02, OPEN = 2.85; // door leaf height, hinge height, hinge z in the cell, open angle (rad)
const LIFT = 0.1; // the model rests on a base board this high (flush on the table the cell floors lost the depth test against the planks)
const S = 0.07; // the model's scale (24 m of cutaway -> 1.7 m of model)
const MZ = -0.84; // the model's stern end on the table (scene z)
const mz = (z: number) => z * S + MZ; // model z -> scene z
const pp = (aim: P['aim'], off: N3, fov: number, roll = 0): P => ({ aim, d: Math.hypot(off[0], off[2]), az: (Math.atan2(off[0], off[2]) * 180) / Math.PI, dy: off[1], fov, roll });

function canvasTex(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  draw(cv.getContext('2d')!);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
const texMat = (t: THREE.Texture) => new THREE.MeshStandardMaterial({ map: t, roughness: 0.9 });

export function registerR11Cut(film: Film) {
  const X = C_API.X(film);
  const cut = X.cut;
  const root = new THREE.Group();
  root.position.copy(OFF.cut);
  film.scene.add(root);
  root.add(cut.group);
  cut.group.position.set(0, LIFT, MZ); // lifted off the planks: the cell floors were coplanar with the table top (z-fight, table shadows bled through)
  cut.group.scale.setScalar(S);
  { const bm = cut.berg.children[0] as THREE.Mesh; bm.position.y = (bm.userData.baseOffset ?? 0) - LIFT / S / 1.15; } // the lump of ice stands on the table itself (flat base on the planks), not on the model's base board
  const old = film.scenes.cut!;
  // ---- restyle the model: a real hull, not blue blocks
  const steelWall = '#7d8794', deck = '#c99a62', bulkC = '#a3acb8', doorC = '#4e5763', hullC = '#4a525e', redC = '#8e3027';
  X.cut.cells.forEach((c, i) => {
    c.mats[0].color.set(deck); c.mats[1].color.set(steelWall); c.mats[2].color.set(steelWall);
    c.base = c.mats.map((m) => m.color.clone());
    (c.bulk.material as THREE.MeshStandardMaterial).color.set(bulkC);
    (c.door.material as THREE.MeshStandardMaterial).color.set(doorC);
    (c.rip.material as THREE.MeshStandardMaterial).color.set('#6b2a24'); (c.rip.material as THREE.MeshStandardMaterial).emissiveIntensity = 0;
    const w = c.water.material as THREE.MeshStandardMaterial; w.color.set('#3e86c2'); w.emissive.set('#1c4f86'); w.emissiveIntensity = 0.18; w.opacity = 0.82;
    const cargo = c.g.children[5] as THREE.Mesh; // crate / barrel / boiler: muted wood and steel
    if (cargo && cargo.material) (cargo.material as THREE.MeshStandardMaterial).color.set(i % 3 === 0 ? '#8d6a43' : i % 3 === 1 ? '#6c5a46' : '#59606c');
    c.g.children.forEach((ch) => { const m = ch as THREE.Mesh; if (m.material && (m.material as THREE.MeshStandardMaterial).color) { const col = (m.material as THREE.MeshStandardMaterial).color; if (col.getHexString() === 'd2402c') col.set(redC); if (col.getHexString() === '2b3350') col.set(hullC); } });
  });
  (cut.tip.material as THREE.MeshStandardMaterial).color.set(hullC);
  cut.ship.children.forEach((ch) => { const m = ch as THREE.Mesh; if (m.isMesh && m.material && (m.material as THREE.MeshStandardMaterial).color && (m.material as THREE.MeshStandardMaterial).color.getHexString() === '2b3350') (m.material as THREE.MeshStandardMaterial).color.set(hullC); });
  // the padlock hangs on the front door (cell 14)
  const padlock = new THREE.Group();
  box(0.5, 0.42, 0.2, mat('#d6a73a', { rough: 0.35, metal: 0.4 }), 0, -0.1, 0.16, padlock);
  tor(0.18, 0.05, mat('#b9bcc4', { rough: 0.3, metal: 0.6 }), 0, 0.17, 0.16, padlock, 14).scale.set(1, 1.2, 1);
  padlock.visible = false;
  // ---- the watertight doors: a steel leaf in a brass frame, hung from a brass barrel hinge under a lintel beam between the two side walls;
  // closed it hangs against the bulkhead, open it is swung up and back over its own compartment (R10's doors were dark slabs that fell in from the sky)
  const steelD = mat('#8d97a5', { rough: 0.45, metal: 0.3 }), steelRib = mat('#6c7684', { rough: 0.5, metal: 0.3 });
  const brassD = mat('#d9a93e', { rough: 0.35, metal: 0.45 }), pinD = mat('#3b3f48', { rough: 0.4, metal: 0.5 });
  const doorFix: THREE.Group[] = [];
  const noShadow = (o: THREE.Object3D) => o.traverse((m) => { const q = m as THREE.Mesh; if (q.isMesh) { q.castShadow = false; q.receiveShadow = false; } });
  X.cut.cells.forEach((c, i) => {
    const w = (c.door.geometry as THREE.BoxGeometry).parameters.width, W = w + 0.5; // cell width
    const d = c.door;
    d.geometry.dispose(); d.geometry = new THREE.BoxGeometry(w, DH, 0.14); d.geometry.translate(0, -DH / 2, 0); // pivot on the top edge
    d.material = steelD; d.castShadow = false;
    const F = 0.13;
    for (const sg of [1, -1]) { // both faces are finished: the cutaway camera sees the leaf from the stern side
      const fz = 0.1 * sg;
      box(w, F, 0.06, brassD, 0, -F / 2, fz, d); box(w, F, 0.06, brassD, 0, -DH + F / 2, fz, d);
      box(F, DH - 2 * F, 0.06, brassD, -w / 2 + F / 2, -DH / 2, fz, d); box(F, DH - 2 * F, 0.06, brassD, w / 2 - F / 2, -DH / 2, fz, d);
      box(w - 2 * F, 0.12, 0.05, steelRib, 0, -DH / 2, fz - 0.01 * sg, d); // one stiffener rib behind the wheel
      if (sg > 0) continue; // the hand wheel is on the stern face only (the cutaway camera side)
      const hub = cyl(0.07, 0.07, 0.07, brassD, 0, -DH / 2, fz + 0.045 * sg, 12, d); hub.rotation.x = Math.PI / 2; // hand wheel: hub, rim, two spokes
      tor(0.22, 0.045, brassD, 0, -DH / 2, fz + 0.06 * sg, d, 20);
      box(0.44, 0.05, 0.04, brassD, 0, -DH / 2, fz + 0.06 * sg, d); box(0.05, 0.44, 0.04, brassD, 0, -DH / 2, fz + 0.06 * sg, d);
    }
    // the hinge: a steel pin through the whole width, brass knuckles alternating between leaf and lintel
    const fix = new THREE.Group(); fix.position.set(0, 0, DZ); c.g.add(fix); doorFix.push(fix);
    box(W - 0.3, 0.2, 0.2, steelRib, 0, PIV + 0.1, -0.12, fix); // the lintel beam, resting on both side walls
    const pin = cyl(0.04, 0.04, W - 0.34, pinD, 0, PIV, 0, 10, fix); pin.rotation.z = Math.PI / 2;
    const nk = Math.max(5, Math.round(w / 0.9)) | 1, kw = (w - 0.1) / nk;
    for (let k = 0; k < nk; k++) {
      const kx = -w / 2 + 0.05 + (k + 0.5) * kw, onDoor = k % 2 === 0;
      const kn = cyl(0.085, 0.085, kw - 0.015, brassD, onDoor ? kx : kx, onDoor ? 0 : PIV, 0, 14, onDoor ? d : fix); kn.rotation.z = Math.PI / 2;
    }
    noShadow(d); noShadow(fix);
    d.userData.fix = fix;
  });
  cut.group.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.receiveShadow = false; }); // the model casts onto the table but does not shade itself (the dark wedges on the cell floors)
  X.cut.cells[14].door.add(padlock); padlock.position.set(0.75, -DH / 2 - 0.1, 0);

  // ---- the workshop
  { // the model rests on a wooden cradle (two long rails and three cross rails under the outer walls and bulkhead ends); a flat board under the floors lost the depth test against them
    const rail = mat('#4a3322', { rough: 0.8 }), RH = LIFT - 0.007, z0 = MZ - 0.05, z1 = MZ + NCELL * CELL_L * S + 0.12;
    for (const sx of [-1, 1]) box(0.045, RH, z1 - z0, rail, sx * 0.25, RH / 2, (z0 + z1) / 2, root);
    for (const zz of [z0 + 0.03, (z0 + z1) / 2, z1 - 0.03]) box(0.56, 0.04, 0.05, rail, 0, 0.02, zz, root);
  }
  const wood = [mat('#a8703d', { rough: 0.8 }), mat('#9a6334', { rough: 0.8 })];
  const planks: THREE.Mesh[] = []; for (let i = 0; i < 8; i++) planks.push(box(3.0, 0.06, 0.2, wood[i % 2], 0, -0.03, -0.77 + i * 0.22, root))
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(0.1, 0.72, 0.1, mat('#6e4526', { rough: 0.8 }), sx * 1.35, -0.42, sz * 0.7, root);
  box(2.9, 0.1, 0.08, mat('#6e4526', { rough: 0.8 }), 0, -0.12, -0.8, root); box(2.9, 0.1, 0.08, mat('#6e4526', { rough: 0.8 }), 0, -0.12, 0.8, root);
  const floor = box(14, 0.1, 10, mat('#5a4636', { rough: 0.9 }), 0, -0.82, 0, root);
  for (let i = 0; i < 12; i++) box(14, 0.012, 0.03, mat('#3a2c22'), 0, -0.76, -4.5 + i * 0.8, root);
  void floor;
  // back wall (behind the bow): teal plaster, a warm window, a pegboard with tools, a shelf with tins and books, a framed blueprint
  const WZ = 1.55;
  box(9, 3.4, 0.12, mat('#3f6e77', { rough: 0.9 }), 0, 1.0, WZ, root);
  box(9, 0.14, 0.14, mat('#2b4850', { rough: 0.8 }), 0, -0.3, WZ - 0.06, root);
  const win = new THREE.Group();
  box(1.3, 1.5, 0.05, mat('#fff1cf', { rough: 0.5, emissive: '#ffe0a0', ei: 0.9 }), 0, 0, 0, win);
  box(1.4, 0.07, 0.09, mat('#e9e2d0'), 0, 0.78, 0.02, win); box(1.4, 0.07, 0.09, mat('#e9e2d0'), 0, -0.78, 0.02, win);
  box(0.07, 1.6, 0.09, mat('#e9e2d0'), -0.7, 0, 0.02, win); box(0.07, 1.6, 0.09, mat('#e9e2d0'), 0.7, 0, 0.02, win);
  box(0.05, 1.5, 0.09, mat('#e9e2d0'), 0, 0, 0.02, win); box(1.3, 0.05, 0.09, mat('#e9e2d0'), 0, 0.1, 0.02, win);
  win.position.set(-1.3, 1.35, WZ - 0.1); root.add(win);
  const peg = box(1.7, 1.1, 0.03, mat('#7a5a3a', { rough: 0.9 }), 1.05, 0.95, WZ - 0.08, root); void peg;
  const tool = (w: number, h: number, c: string, x: number, y: number, r = 0) => { const b = box(w, h, 0.03, mat(c, { rough: 0.5, metal: 0.3 }), x, y, WZ - 0.11, root); b.rotation.z = r; return b; };
  tool(0.04, 0.34, '#4a3220', 0.55, 1.0); tool(0.2, 0.07, '#555d68', 0.55, 1.2); // hammer
  tool(0.5, 0.07, '#c8ccd2', 1.15, 1.15, 0.12); tool(0.13, 0.07, '#4a3220', 0.93, 1.1, 0.12); // saw
  cyl(0.09, 0.09, 0.03, mat('#d9b04a', { rough: 0.5 }), 1.65, 1.0, WZ - 0.11, 20, root).rotation.x = Math.PI / 2; // tape measure
  tool(0.04, 0.4, '#555d68', 0.82, 0.78); tool(0.04, 0.38, '#555d68', 0.9, 0.78); // two chisels
  box(1.9, 0.05, 0.3, mat('#6e4526', { rough: 0.8 }), -0.2, 0.55, WZ - 0.22, root); // shelf
  const tinC = ['#c8402f', '#3b78c9', '#e0b53a', '#4b9a5a', '#c8402f'];
  tinC.forEach((c, i) => { cyl(0.07, 0.07, 0.11, mat(c, { rough: 0.5 }), -0.85 + i * 0.17, 0.635, WZ - 0.22, 18, root); tor(0.07, 0.01, mat('#cfd3d8', { rough: 0.3, metal: 0.5 }), -0.85 + i * 0.17, 0.69, WZ - 0.22, root, 14).rotation.x = Math.PI / 2; });
  [['#7a2c2c', 0.3], ['#2c4a7a', 0.24], ['#3e6b45', 0.28], ['#6b5a2c', 0.22]].forEach(([c, h], i) => box(0.05, h as number, 0.18, mat(c as string, { rough: 0.7 }), 0.05 + i * 0.065, 0.575 + (h as number) / 2 - 0.0, WZ - 0.22, root));
  const bp = canvasTex(512, 256, (c) => {
    c.fillStyle = '#1f4f8f'; c.fillRect(0, 0, 512, 256);
    c.strokeStyle = '#d9ecff'; c.lineWidth = 2.4;
    c.beginPath(); c.moveTo(40, 150); c.lineTo(440, 150); c.lineTo(480, 120); c.lineTo(440, 100); c.lineTo(40, 100); c.closePath(); c.stroke();
    for (let i = 1; i < 16; i++) { c.beginPath(); c.moveTo(40 + i * 25, 100); c.lineTo(40 + i * 25, 150); c.stroke(); }
    c.fillStyle = '#d9ecff'; c.font = '700 22px Inter, Arial, sans-serif'; c.fillText('LINER  -  WATERTIGHT COMPARTMENTS', 40, 60); c.font = '600 16px Inter, Arial, sans-serif'; c.fillText('16', 440, 190);
    c.strokeRect(10, 10, 492, 236);
  });
  const frame = box(1.15, 0.6, 0.03, mat('#d8d0bc'), 0.05 + 0.0, 1.9, WZ - 0.08, root); void frame;
  const bpm = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 0.5), texMat(bp)); bpm.position.set(0.05, 1.9, WZ - 0.1); bpm.rotation.y = Math.PI; root.add(bpm);
  // the desk lamp (a lit shade, no extra light)
  const lamp = new THREE.Group();
  cyl(0.09, 0.1, 0.03, mat('#2a2c32', { rough: 0.5, metal: 0.3 }), 0, 0.015, 0, 18, lamp);
  box(0.025, 0.42, 0.025, mat('#2a2c32', { metal: 0.3 }), 0, 0.22, 0, lamp);
  const arm = box(0.28, 0.022, 0.022, mat('#2a2c32', { metal: 0.3 }), 0.1, 0.44, 0, lamp); arm.rotation.z = 0.25;
  const shade = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.12, 20, 1, true), new THREE.MeshStandardMaterial({ color: '#2f6f52', roughness: 0.6, side: THREE.DoubleSide, emissive: '#ffd98a', emissiveIntensity: 0.25 }));
  shade.position.set(0.25, 0.47, 0); shade.rotation.z = Math.PI; shade.castShadow = true; lamp.add(shade);
  sph(0.04, mat('#fff4cf', { emissive: '#ffe9a8', ei: 1.0 }), 0.25, 0.43, 0, lamp, 12, 8);
  lamp.position.set(-1.1, 0, 0.65); lamp.scale.setScalar(1.3); root.add(lamp);
  // mug with pencils, ruler, a coil of tape
  const mug = new THREE.Group();
  cyl(0.05, 0.05, 0.1, mat('#c8553d', { rough: 0.6 }), 0, 0.05, 0, 20, mug);
  for (let i = 0; i < 3; i++) { const p = cyl(0.006, 0.006, 0.2, mat(['#e0b53a', '#3b78c9', '#c8402f'][i]), (i - 1) * 0.012, 0.15, 0, 6, mug); p.rotation.z = (i - 1) * 0.15; }
  mug.position.set(1.0, 0, 0.5); root.add(mug);
  const ruler = box(0.5, 0.004, 0.04, mat('#d9b86a', { rough: 0.6 }), 0.9, 0.002, -0.35, root); ruler.rotation.y = 0.15;
  for (let i = 0; i < 25; i++) { const tk = box(0.002, 0.002, i % 5 === 0 ? 0.016 : 0.009, mat('#2a1f1a'), 0.9 - 0.24 + i * 0.02, 0.005, -0.35 + (i % 5 === 0 ? -0.012 : -0.016) + 0.0, root); tk.rotation.y = 0.15; tk.position.x = 0.9 + Math.cos(0.15) * (-0.24 + i * 0.02); tk.position.z = -0.35 - Math.sin(0.15) * (-0.24 + i * 0.02) - 0.012; }
  // the ice cube tray: 2 x 8 cups, 16 cubes
  const trayG = new THREE.Group();
  const trayC = mat('#3f9bd6', { rough: 0.35 }), TL = 0.72, TW = 0.3, TH = 0.04;
  box(TW, 0.008, TL, trayC, 0, 0.004, 0, trayG);
  for (let i = 0; i <= 8; i++) box(TW, TH, 0.008, trayC, 0, TH / 2, -TL / 2 + (i / 8) * TL, trayG);
  for (let k = 0; k <= 2; k++) box(0.008, TH, TL, trayC, -TW / 2 + (k / 2) * TW, TH / 2, 0, trayG);
  const cubeM = new THREE.MeshStandardMaterial({ color: '#bfe6fb', roughness: 0.15, emissive: '#7fbfe8', emissiveIntensity: 0.25, flatShading: true });
  for (let i = 0; i < 8; i++) for (let k = 0; k < 2; k++) { const cb = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.034, 0.075), cubeM); cb.position.set(-TW / 4 + k * (TW / 2), 0.02, -TL / 2 + (i + 0.5) * (TL / 8)); cb.castShadow = true; trayG.add(cb); }
  trayG.position.set(-0.62, 0, 0.08); root.add(trayG);

  // ---- the scene def (replaces R10's): same animation functions, a warm workshop light
  const mood = { name: 'shop', hemiSky: '#cfe0f0', hemiGround: '#8a6a4a', hemi: 1.5, keyColor: '#ffe9c8', key: 2.2, keyDir: V(-0.25, 1, -0.7).normalize(), fog: '#7f98a2', fogD: 0, clear: '#2d4a52', ink: 0.8, bloom: 0.08, bloomThr: 1.3, grade: { exposure: 1.0, sat: 1.0, contrast: 1.05, lift: 0.03 }, tint: [1, 1, 1] as [number, number, number] };
  film.scenes.cut = {
    group: root,
    update: (_t, cam) => {
      if (cam.near !== 0.2) { cam.near = 0.2; cam.far = 80; cam.updateProjectionMatrix(); } // depth precision for the ink's depth edge: the nearest model surface is >0.5 m away (the 0.05 m near plane drew faint dotted lines along the floor quads)
      film.rig.apply(mood as never, V(0, 0, 0).add(OFF.cut), 2.2, 1);
      // a 4.4 m box: tight depth range and a bias scaled to the 8 mm model walls (the room defaults, 3 cm, shifted the shadows into stair-steps)
      const sh = film.rig.key.shadow; sh.normalBias = 0.006; sh.bias = -0.0003; sh.radius = 3;
      if (sh.camera.near !== 40) { sh.camera.near = 40; sh.camera.far = 80; sh.camera.updateProjectionMatrix(); }
    },
    light: () => ({ clear: new THREE.Color(mood.clear), grade: mood.grade, ink: mood.ink, bloom: mood.bloom, bloomThr: mood.bloomThr, tint: [1, 1, 1], post: { haze: { color: [0.5, 0.6, 0.65], density: 0 }, ca: { strength: 0 }, rays: { on: false, strength: 0 }, ao: { on: false, radius: 0.045, strength: 0, bias: 0.004 } } }),
  };
  void old;
  (film as unknown as { cutRoot: { padlock: THREE.Object3D } }).cutRoot = { padlock };
}

/** advance the model to time t (R10's animation functions) and strip the comic bits */
function poseModel(film: Film, t: number, phase: 'rest' | 'swerve' | 'head') {
  const x = C_API.X(film), c = x.cut;
  C_API.reset(t, x);
  if (phase === 'swerve') C_API.swerve(t, x);
  if (phase === 'head') C_API.headOn(t, x);
  for (const m of x.clangs) m.visible = false;
  for (const f of x.flash) f.visible = false;
  c.lockIcon.visible = false; c.oceanFront.visible = false; c.ocean.visible = false; c.alarm.intensity = 0;
  x.tray.visible = false; x.rim.visible = false;
  const giant = t < T.built - 0.2;
  c.cells.forEach((cell, i) => {
    cell.tray.visible = false;
    cell.label.visible = !giant && t > T.built + i * 0.09 + 0.1;
    cell.label.scale.setScalar(1.5); // the stencil is painted: it does not pop
    cell.mats.forEach((m, j) => m.color.copy(cell.base[j])); // no red wash on the walls
    cell.water.visible = cell.water.scale.y > 0.03; // a dry compartment has no water: R10 drew a zero-thickness blue sheet over the floor
  });
  // the doors: R10's drop-in is replaced by a hinged swing (up and back = open, hanging = closed), slamming on the CLANG cues
  const head = phase === 'head';
  c.cells.forEach((cell, i) => {
    const d = cell.door, fix = d.userData.fix as THREE.Group;
    const land = DOOR_HIT[14 - i];
    const kd = land === undefined ? 0 : Math.min(1, Math.max(0, (t - (land - 0.1)) / 0.1));
    const since = t - land, wob = land !== undefined && since > 0 ? 0.1 * Math.exp(-since * 14) * Math.abs(Math.sin(since * 38)) : 0;
    d.visible = head; fix.visible = head;
    d.position.set(0, PIV, DZ); d.rotation.set(-((1 - kd * kd) * OPEN + wob), 0, 0);
  });
  const pad = (film as unknown as { cutRoot: { padlock: THREE.Object3D } }).cutRoot.padlock;
  pad.visible = t >= T.lock;
}

export function cutShotsR11(film: Film): Shot[] {
  const out: Shot[] = [];
  const mk = (a: number, b: number, segs: Seg[], phase: 'rest' | 'swerve' | 'head', o: { whipIn?: number; whipOut?: number } = {}): Shot => {
    const rig = makeRig(segs, a, b, { off: OFF.cut, aperture: 0.1, ...o });
    return { a, b, scene: 'cut', dissolve: true, rig: (_f, t) => rig(t), act: (f, t) => poseModel(f, t, phase) };
  };
  const mid: N3 = [0, 0.06, mz(12)];
  // C1 "Here is why it works. The Titanic wasn't one giant room." one long room: the whole table, then a push in on the hull
  out.push(mk(T.here, T.built - 0.5, [
    { t0: T.here, t1: 27.9, cls: 'decay', a: pp([0.1, 0.15, 0.3], [0.9, 1.0, -2.0], 62), b: pp([0.0, 0.1, mz(12)], [0.55, 0.95, -1.35], 56) },
    { t0: 27.9, t1: T.built - 0.5, cls: 'drift', a: pp([0.0, 0.1, mz(12)], [0.55, 0.95, -1.35], 56), b: pp([0.0, 0.08, mz(12)], [0.5, 0.9, -1.2], 54, 1.5) },
  ], 'rest'));
  // C2 "built like an ice cube tray with 16 watertight walls": the bulkheads stand up, the camera goes to the real tray and back (bell, bell), then eases out (ramp)
  const tray: N3 = [-0.62, 0.03, 0.08];
  out.push(mk(T.built - 0.5, T.swerving, [
    { t0: T.built - 0.5, t1: 29.8, cls: 'decay', a: pp([0.0, 0.08, mz(12)], [0.5, 0.9, -1.2], 54, 1.5), b: pp([0.0, 0.08, mz(12)], [0.45, 0.85, -1.1], 52) },
    { t0: 29.8, t1: 30.9, cls: 'bell', a: pp([0.0, 0.08, mz(12)], [0.45, 0.85, -1.1], 52), b: pp(tray, [0.5, 0.55, -0.55], 50, -2) },
    { t0: 30.9, t1: 32.3, cls: 'bell', a: pp(tray, [0.5, 0.55, -0.55], 50, -2), b: pp([0.0, 0.08, mz(12)], [0.5, 0.95, -1.2], 54, 1) },
    { t0: 32.3, t1: T.swerving, cls: 'ramp', a: pp([0.0, 0.08, mz(12)], [0.5, 0.95, -1.2], 54, 1), b: pp([0.1, 0.08, mz(10)], [0.35, 0.85, -0.95], 52, 2) },
  ], 'rest'));
  // C3 "Swerving scraped open six sections down the side": the camera follows the lump of ice (drift) as it grinds down the hull
  {
    const k0 = T.swerving + 0.1, k1 = T.six + 1.4;
    const iceZ = (t: number) => { const u = Math.max(0, Math.min(1, (t - k0) / (k1 - k0))); const e = 0.5 - 0.5 * Math.cos(Math.PI * u); return cellZ(10) + (cellZ(4) - cellZ(10)) * e; };
    const aim = (t: number): N3 => { const z = lag((u) => [iceZ(u)], t, 0.22)[0]; return [0.18, 0.06, mz(z)]; };
    out.push(mk(T.swerving, T.but, [
      { t0: T.swerving, t1: 34.8, cls: 'decay', a: pp(aim, [-0.5, 1.05, -0.6], 52), b: pp(aim, [-0.45, 0.95, -0.55], 48, 1) },
      { t0: 34.8, t1: 36.6, cls: 'drift', a: pp(aim, [-0.45, 0.95, -0.55], 48, 1), b: pp(aim, [-0.5, 1.0, -0.6], 50, 2) },
      { t0: 36.6, t1: T.but, cls: 'drift', a: pp(aim, [-0.5, 1.0, -0.6], 50, 2), b: pp(aim, [-0.48, 1.02, -0.62], 50, 2.5) },
    ], 'swerve'));
  }
  // C4 "But hitting head-on only crushes the first two front boxes, while the steel doors behind them slam shut and lock the ocean out"
  {
    const zf = NCELL * CELL_L;
    const aim = (t: number): N3 => [0, 0.08, mz(t < 42.9 ? zf - 3 : zf - 3 - ((t - 42.9) / (45.04 - 42.9)) * (zf - 8))];
    out.push(mk(T.but, T.in2, [
      { t0: T.but, t1: 39.2, cls: 'decay', a: pp([0.18, 0.06, mz(5)], [-0.48, 1.02, -0.62], 50), b: pp([0.0, 0.1, mz(zf - 3)], [0.5, 0.9, -0.55], 52, -1) },
      { t0: 39.2, t1: 42.8, cls: 'drift', a: pp([0.0, 0.1, mz(zf - 3)], [0.5, 0.9, -0.55], 52, -1), b: pp([0.0, 0.1, mz(zf - 4)], [0.45, 0.95, -0.55], 52, -1.5) },
      { t0: 42.8, t1: T.in2, cls: 'bell', a: pp([0.0, 0.1, mz(zf - 4)], [0.45, 0.95, -0.55], 52, -1.5), b: pp([0.0, 0.1, mz(9)], [0.6, 1.0, -1.0], 56, 1) },
    ], 'head'));
  }
  void mid;
  return out;
}
