// R11 payoff: the calm sunrise sea, one lifeboat with a chalkboard "1500" bolted to its bow post, then the wheelhouse desk with a printed newspaper
// ("NO WRECK" / "NO MOVIE") and an open rule book with blank pages ("SAFETY LAWS"). Every symbol is a printed or painted thing on a physical object;
// the R10 floating counter, the crossed-out icons and the dissolving safety icons are gone.
import * as THREE from 'three';
import { Film, OFF, Shot } from './film_scratch';
import { perform, lookAt as gaze } from '../../engine/kit/chars';
import { V } from '../../engine/kit/interiors';
import { box, cyl, mat, sph } from '../titanic/kit';
import { at, T } from '../titanic/times';
import { seatSurvivors, seatsR11 } from './r11_people';
import { buildLifeboat, buildPlaque, BOAT_L, BOAT_B } from './r11_boat';
import { makeRig, Seg, P, q30, F30, rampOut, blinkAt, still } from './r11_motion';

type N3 = [number, number, number];
const pp = (aim: P['aim'], off: N3, fov: number, roll = 0): P => ({ aim, d: Math.hypot(off[0], off[2]), az: (Math.atan2(off[0], off[2]) * 180) / Math.PI, dy: off[1], fov, roll });
const BOAT = { x: -50, z: 99.3 };
const DESK = { x: 1.15, z: -0.9 };
const TOP = 0.78;

function canvasTex(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  draw(cv.getContext('2d')!);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
const texMat = (t: THREE.Texture) => new THREE.MeshStandardMaterial({ map: t, roughness: 0.95 });
const FONT = "900 {s}px 'Times New Roman', Georgia, serif";

export function registerR11Pay(film: Film) {
  const room = film.set.room.group;
  // ---- the desk, in the wheelhouse (room coordinates), visible only in the E3/E4 takes: a real captain's pedestal desk (grained wood, tooled leather inlay,
  //      drawers with brass pulls) carrying a printed newspaper, an open rule book, an inkwell with a pen, a brass bell and a tea cup on a saucer
  const desk = new THREE.Group();
  const rn = (seed: number) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  const woodTex = (base: [number, number, number], seed: number, horizontal = true) => canvasTex(512, 512, (c) => {
    const r = rn(seed);
    c.fillStyle = `rgb(${base[0]},${base[1]},${base[2]})`; c.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 120; i++) { // long grain lines
      const y = r() * 512, h = 1 + r() * 3, k = (r() - 0.5) * 0.28;
      c.fillStyle = `rgba(${k > 0 ? 255 : 20},${k > 0 ? 220 : 10},${k > 0 ? 170 : 6},${Math.abs(k) * 0.55})`;
      if (horizontal) c.fillRect(0, y, 512, h); else c.fillRect(y, 0, h, 512);
    }
    for (let i = 0; i < 3; i++) { // knots
      const x = r() * 512, y = r() * 512;
      for (let k = 4; k > 0; k--) { c.strokeStyle = `rgba(40,20,8,${0.12 + 0.05 * (5 - k)})`; c.lineWidth = 2; c.beginPath(); c.ellipse(x, y, k * 9, k * 3.2, 0, 0, 6.283); c.stroke(); }
    }
  });
  const wmat = (base: [number, number, number], seed: number, horizontal = true) => new THREE.MeshStandardMaterial({ map: woodTex(base, seed, horizontal), roughness: 0.55 });
  const wTop = wmat([128, 78, 40], 5), wSide = wmat([112, 66, 34], 9, false), wDark = wmat([78, 44, 22], 3), brass = mat('#d9a43a', { rough: 0.3, metal: 0.6, flat: false });
  const DW = 1.5, DD = 0.85;
  // top slab with a leather inlay (tooled gold border) and a brass edge line
  box(DW, 0.045, DD, wTop, 0, TOP - 0.0225, 0, desk);
  const leather = canvasTex(1024, 640, (c) => {
    c.fillStyle = '#2d4a3a'; c.fillRect(0, 0, 1024, 640);
    const r = rn(21); for (let i = 0; i < 2600; i++) { c.fillStyle = `rgba(${r() < 0.5 ? '255,255,255' : '0,0,0'},${0.03 + r() * 0.05})`; c.fillRect(r() * 1024, r() * 640, 2 + r() * 3, 2 + r() * 3); }
    c.strokeStyle = '#d9b25a'; c.lineWidth = 5; c.strokeRect(22, 22, 980, 596); c.lineWidth = 2.5; c.strokeRect(36, 36, 952, 568);
    for (const [x, y] of [[22, 22], [1002, 22], [22, 618], [1002, 618]]) { c.beginPath(); c.arc(x, y, 14, 0, 6.283); c.stroke(); }
  });
  const inlay = new THREE.Mesh(new THREE.PlaneGeometry(DW - 0.16, DD - 0.14), new THREE.MeshStandardMaterial({ map: leather, roughness: 0.7 }));
  inlay.rotation.x = -Math.PI / 2; inlay.position.set(0, TOP + 0.002, 0); desk.add(inlay);
  box(DW + 0.02, 0.012, DD + 0.02, brass, 0, TOP - 0.052, 0, desk);
  // two drawer pedestals and a centre drawer over the kneehole
  const PH = TOP - 0.06, PW = 0.44;
  for (const sx of [-1, 1]) {
    const px = sx * (DW / 2 - PW / 2 - 0.02);
    box(PW, PH, DD - 0.06, wSide, px, PH / 2, 0, desk);
    for (let k = 0; k < 3; k++) { // three drawer fronts, each a raised panel with a brass pull and a keyhole plate
      const h = (PH - 0.1) / 3 - 0.02, y = 0.07 + k * ((PH - 0.1) / 3) + h / 2;
      box(PW - 0.06, h, 0.02, wmat([138, 86, 44], 30 + k + (sx > 0 ? 7 : 0)), px, y, DD / 2 - 0.025, desk);
      box(PW - 0.12, h - 0.06, 0.008, wDark, px, y, DD / 2 - 0.012, desk);
      box(0.12, 0.016, 0.02, brass, px, y + h * 0.18, DD / 2 + 0.004, desk);
      sph(0.02, brass, px - 0.07, y + h * 0.18, DD / 2 + 0.006, desk, 10, 8); sph(0.02, brass, px + 0.07, y + h * 0.18, DD / 2 + 0.006, desk, 10, 8);
    }
  }
  box(DW - 2 * PW - 0.08, 0.1, 0.02, wmat([138, 86, 44], 44), 0, TOP - 0.13, DD / 2 - 0.1, desk);
  sph(0.022, brass, -0.12, TOP - 0.13, DD / 2 - 0.085, desk, 10, 8); sph(0.022, brass, 0.12, TOP - 0.13, DD / 2 - 0.085, desk, 10, 8);
  box(DW - 2 * PW - 0.08, TOP - 0.2, 0.03, wDark, 0, (TOP - 0.2) / 2 + 0.04, -DD / 2 + 0.08, desk); // kneehole back panel
  box(DW + 0.04, 0.05, DD + 0.04, wDark, 0, 0.025, 0, desk); // plinth
  // the newspaper: a printed front page folded once, lying flat; text and rules are ink on paper (no symbols off the object)
  const np = canvasTex(1280, 920, (c) => {
    c.fillStyle = '#f3ecd6'; c.fillRect(0, 0, 1280, 920);
    const r = rn(77); for (let i = 0; i < 3000; i++) { c.fillStyle = `rgba(120,100,60,${0.02 + r() * 0.04})`; c.fillRect(r() * 1280, r() * 920, 2 + r() * 4, 2); }
    c.fillStyle = '#17121f'; c.textAlign = 'center';
    c.font = FONT.replace('{s}', '76'); c.fillText('THE MORNING POST', 640, 100);
    c.fillRect(46, 120, 1188, 7); c.fillRect(46, 134, 1188, 3);
    c.font = '700 26px Georgia, serif'; c.fillText('LONDON  -  APRIL 1912  -  ONE PENNY', 640, 172);
    c.font = FONT.replace('{s}', '200'); c.fillText('NO WRECK', 640, 350);
    c.font = '700 34px Georgia, serif'; c.fillText('The liner floats. Everyone comes home.', 640, 405);
    for (let i = 0; i < 5; i++) { c.fillRect(60, 438 + i * 17, 540, 7); c.fillRect(680, 438 + i * 17, 540, 7); }
    c.fillRect(46, 540, 1188, 4);
    c.font = FONT.replace('{s}', '200'); c.fillText('NO MOVIE', 640, 730);
    c.font = '700 34px Georgia, serif'; c.fillText('Nothing happened that anyone would film.', 640, 785);
    for (let i = 0; i < 5; i++) { c.fillRect(60, 812 + i * 17, 540, 7); c.fillRect(680, 812 + i * 17, 540, 7); }
    c.fillStyle = 'rgba(70,50,20,0.18)'; c.fillRect(638, 0, 4, 920); // the fold
  });
  const NW = 0.66, NH = 0.474;
  const ng = new THREE.PlaneGeometry(NW, NH, 24, 1);
  { const ps = ng.attributes.position as THREE.BufferAttribute; for (let i = 0; i < ps.count; i++) { const u = ps.getX(i) / NW; ps.setZ(i, 0.012 * Math.cos(u * Math.PI * 2) * 0.5 + 0.006 * (1 - Math.abs(u) * 2)); } ng.computeVertexNormals(); }
  const news = new THREE.Mesh(ng, new THREE.MeshStandardMaterial({ map: np, roughness: 0.95 }));
  news.rotation.x = -Math.PI / 2; news.position.set(-0.3, TOP + 0.016, 0.02); news.rotation.z = 0.05; desk.add(news);
  const stack = new THREE.Group();
  for (let i = 0; i < 3; i++) box(NW - 0.012 * (i + 1), 0.0016, NH - 0.01 * (i + 1), mat(i % 2 ? '#e4dbc0' : '#efe7cf'), 0, 0.0008 + i * 0.0017, 0, stack).rotation.y = (i - 1) * 0.03; // a few sheets under it
  stack.position.set(-0.3, TOP + 0.002, 0.02); stack.rotation.y = -0.05; desk.add(stack);
  // the open rule book: cover boards, two stacks of pages with edge lines, a ribbon; the left page carries the title, the rest of its ruled lines are empty
  const bk = canvasTex(1280, 800, (c) => {
    c.fillStyle = '#f4ecd2'; c.fillRect(0, 0, 1280, 800);
    const r = rn(55); for (let i = 0; i < 2400; i++) { c.fillStyle = `rgba(120,100,60,${0.02 + r() * 0.04})`; c.fillRect(r() * 1280, r() * 800, 2 + r() * 4, 2); }
    const g = c.createLinearGradient(560, 0, 640, 0); g.addColorStop(0, 'rgba(60,40,20,0)'); g.addColorStop(1, 'rgba(60,40,20,0.28)'); c.fillStyle = g; c.fillRect(560, 0, 80, 800);
    const g2 = c.createLinearGradient(640, 0, 720, 0); g2.addColorStop(0, 'rgba(60,40,20,0.28)'); g2.addColorStop(1, 'rgba(60,40,20,0)'); c.fillStyle = g2; c.fillRect(640, 0, 80, 800);
    c.fillStyle = '#17121f'; c.textAlign = 'center'; c.font = FONT.replace('{s}', '96'); c.fillText('SAFETY', 320, 170); c.fillText('LAWS', 320, 275);
    c.fillRect(120, 305, 400, 6); c.fillRect(120, 320, 400, 2.5);
    c.strokeStyle = '#7f9bb8'; c.lineWidth = 3;
    for (let i = 0; i < 8; i++) { const y = 380 + i * 48; c.beginPath(); c.moveTo(70, y); c.lineTo(570, y); c.stroke(); }
    for (let i = 0; i < 15; i++) { const y = 80 + i * 48; c.beginPath(); c.moveTo(710, y); c.lineTo(1210, y); c.stroke(); }
    c.strokeStyle = '#c0504a'; c.lineWidth = 3.5; c.beginPath(); c.moveTo(760, 50); c.lineTo(760, 760); c.stroke();
  });
  const book = new THREE.Group();
  const cover = mat('#5a2218', { rough: 0.55 });
  box(0.66, 0.012, 0.46, cover, 0, 0.006, 0, book);
  box(0.02, 0.05, 0.46, cover, 0, 0.025, 0, book); // the spine
  for (const sx of [-1, 1]) { box(0.292, 0.036, 0.42, mat('#efe6cb'), sx * 0.155, 0.03, 0, book) }
  const pg = new THREE.PlaneGeometry(0.6, 0.4, 30, 1);
  { const ps = pg.attributes.position as THREE.BufferAttribute; for (let i = 0; i < ps.count; i++) { const u = ps.getX(i) / 0.6; ps.setZ(i, 0.012 * (1 - Math.min(1, Math.abs(u) * 2) ** 2) + 0.0004); } pg.computeVertexNormals(); }
  const pages = new THREE.Mesh(pg, new THREE.MeshStandardMaterial({ map: bk, roughness: 0.9 })); pages.rotation.x = -Math.PI / 2; pages.position.set(0, 0.049, 0); book.add(pages);
  // a pen lying on the right page: black barrel, gold band and cap (travels with the book, never floats)
  const pen = new THREE.Group();
  cyl(0.0075, 0.0075, 0.15, mat('#17121f', { rough: 0.3 }), 0, 0, 0, 12, pen).rotation.z = Math.PI / 2;
  cyl(0.0082, 0.0082, 0.012, brass, 0.03, 0, 0, 12, pen).rotation.z = Math.PI / 2;
  cyl(0.0082, 0.0082, 0.05, brass, -0.085, 0, 0, 12, pen).rotation.z = Math.PI / 2;
  pen.position.set(0.18, 0.065, 0.1); pen.rotation.y = 0.35; book.add(pen);
  book.position.set(0.4, TOP + 0.004, 0.02); book.rotation.y = 0.05; desk.add(book);
  // standing props: inkwell with a quill, a brass desk bell, a tea cup on a saucer
  const ink = new THREE.Group();
  cyl(0.05, 0.055, 0.05, mat('#17121f', { rough: 0.25, metal: 0.2 }), 0, 0.025, 0, 18, ink);
  cyl(0.052, 0.052, 0.012, brass, 0, 0.056, 0, 18, ink);
  const quill = cyl(0.003, 0.003, 0.26, mat('#f2ead2'), 0.03, 0.17, 0, 6, ink); quill.rotation.z = -0.35;
  const vane = box(0.012, 0.12, 0.002, mat('#f6efdc'), 0.075, 0.23, 0, ink); vane.rotation.z = -0.35;
  ink.position.set(-0.62, TOP + 0.004, -0.26); desk.add(ink);
  const bell = new THREE.Group();
  cyl(0.07, 0.07, 0.012, brass, 0, 0.006, 0, 24, bell);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.06, 22, 10, 0, Math.PI * 2, 0, Math.PI / 2), brass); dome.position.y = 0.012; dome.castShadow = true; bell.add(dome);
  sph(0.012, brass, 0, 0.078, 0, bell, 10, 8);
  bell.position.set(0.62, TOP + 0.004, -0.27); desk.add(bell);
  const cup = new THREE.Group();
  cyl(0.075, 0.07, 0.01, mat('#f1ede2', { rough: 0.3 }), 0, 0.005, 0, 24, cup);
  cyl(0.05, 0.035, 0.06, mat('#f1ede2', { rough: 0.3 }), 0, 0.04, 0, 22, cup);
  cyl(0.044, 0.044, 0.004, mat('#5a2a14', { rough: 0.2 }), 0, 0.068, 0, 22, cup);
  const hdl = new THREE.Mesh(new THREE.TorusGeometry(0.02, 0.006, 8, 14, Math.PI), mat('#f1ede2', { rough: 0.3 })); hdl.position.set(0.055, 0.045, 0); hdl.rotation.z = -Math.PI / 2; cup.add(hdl);
  cup.position.set(0.16, TOP + 0.004, -0.3); desk.add(cup);
  desk.position.set(DESK.x, 0, DESK.z); // room coordinates (the room group carries the world offset)
  desk.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = false; m.receiveShadow = true; } });
  desk.visible = false;
  room.add(desk);
  (film as unknown as { desk: THREE.Group }).desk = desk;
  desk.userData.news = new THREE.Group(); desk.userData.news.add(news, stack); desk.add(desk.userData.news);
  desk.userData.book = book;
}

export function payShotsR11(film: Film, base: Shot[]): Shot[] {
  const out: Shot[] = [];
  const pay = base.filter((s) => s.scene === 'payoff'); // E1a, E1b, E2, E3, E4 of R10: the floating liner (the same act poses it)
  const shipAct = pay[0].act;
  const g = film.scenes.payoff!.group;
  const boat = g.children.find((c) => c.userData.prop) as THREE.Object3D;
  boat.visible = false; // the kit lifeboat is replaced by the clean closed boat from r11_boat.ts
  const lb = buildLifeboat();
  g.add(lb.group);
  const sea = () => film.kit.ocean!;
  const cam = () => film.core.camera;
  const mkLayers = (a: number, b: number, segs: Seg[], o: { whipIn?: number; whipOut?: number; aperture?: number } = {}) => makeRig(segs, a, b, { aperture: 0.1, ...o });
  // ================ P "The ship just sits there, floating. 1500 people survive.": one take on the lifeboat with the dented liner behind it; the survivors sit still, then cheer on "1500"
  {
    const a = T.the4, b = T.no;
    const aim: N3 = [BOAT.x + 1, 2.5, BOAT.z - 0.3];
    const rig = mkLayers(a, b, [
      { t0: a, t1: 54.4, cls: 'decay', a: pp(aim, [-30, 4.2, 0.4], 56), b: pp(aim, [-21, 3.6, 0.4], 52) },
      { t0: 54.4, t1: 55.8, cls: 'drift', a: pp(aim, [-21, 3.6, 0.4], 52), b: pp(aim, [-19.5, 3.3, 0.4], 50) },
      { t0: 55.8, t1: b, cls: 'drift', a: pp(aim, [-19.5, 3.3, 0.4], 50), b: pp(aim, [-18.8, 3.1, 0.4], 48, 1) },
    ], { aperture: 0.12 });
    const board = buildPlaque(3.15, 2.1, 1.3);
    board.visible = false; g.add(board);
    // captain at the stern, two survivors amidships, two at the wide part: everyone inside the hull, one lane each (no overlaps)
    const SEATS: [number, number][] = [[0.3, -2.0], [0.3, -0.95], [0.3, 0.95], [0.3, 2.0]];
    out.push({
      ...pay[0], grade: { sat: 0.82 }, a, b, dissolve: true, heading: 84, rig: (_f, t) => rig(t),
      act: (f, t) => {
        shipAct(f, t);
        for (const o of g.children) if (o !== boat && o !== board && o !== lb.group) o.visible = false;
        boat.visible = false;
        const fp = sea().floatPose(BOAT.x, BOAT.z, t * 0.8, 0, 1, BOAT_L, BOAT_B);
        const by = fp.y * 0.8;
        lb.group.visible = true; lb.group.position.set(BOAT.x, by, BOAT.z); lb.group.rotation.set(fp.pitch * 0.5, 0, -fp.roll * 0.5, 'YXZ');
        sea().rings.push({ x: BOAT.x, z: BOAT.z, rx: BOAT_B / 2 - 0.02, rz: BOAT_L / 2 + 0.05, width: 0.55, strength: 1 });
        const pt = fp.pitch * 0.5, rl = -fp.roll * 0.5;
        seatSurvivors(f, t, by, BOAT.x, BOAT.z, seatsR11(f), T.y1500, 0.43, (dx, dz) => -dz * Math.sin(pt) + dx * Math.sin(rl));
        board.visible = true; board.position.set(BOAT.x, by + lb.floorY, BOAT.z - 3.3); board.rotation.set(0, -Math.PI / 2 + 0.05, 0);
      },
    });
  }
  // ================ E3 "No famous wreck ..., no blockbuster movie": the captain behind his desk, the printed front page (decay, bell, ramp)
  const deskAct = (t: number, o: { face: string; mouth?: string; look: [number, N3 | 'cam'][]; showBook: boolean; showNews: boolean }) => {
    const f = film as unknown as { desk: THREE.Group; fgProps: THREE.Object3D[]; cast: Film['cast']; core: Film['core'] };
    for (const x of f.fgProps) x.visible = false;
    f.desk.visible = true; f.desk.userData.news.visible = o.showNews; f.desk.userData.book.visible = o.showBook;
    f.desk.userData.news.position.x = o.showBook ? 0 : 0.2; // alone on the desk (E3) the paper sits mid-desk; beside the book (E4) it is pushed left
    f.cast.fabio.colorMat.uniforms.uOutPx.value = 0;
    const cap = f.cast.fabio, c = f.core.camera, w = V(DESK.x + OFF.bridge.x, 0, DESK.z - 0.62 + OFF.bridge.z);
    cap.place(w.x, w.y, w.z, c, false, { yaw: 0 });
    const pose = still(perform('fabio', 'idle', 0, q30(t), { autoBlink: false, autoBreath: false, overlap: 0 }) as Record<string, unknown>);
    pose.lid = blinkAt(t, 8); pose.face = o.face; if (o.mouth) pose.mouth = o.mouth; pose.hatLift = 0;
    pose.armL = [0.28, 0.2]; pose.armR = [0.28, 0.2];
    const camP = c.position;
    let i = 0; for (let k = 0; k < o.look.length; k++) if (t >= o.look[k][0]) i = k;
    const Z = { turn: 0, look: 0, lookY: 0, tilt: 0 }; // 'cam' = straight at the lens: a fixed pose (a camera-derived turn hovers on the 3/4 head-view threshold and flips every frame)
    const gz = (x: N3 | 'cam') => (x === 'cam' ? Z : gaze({ head: [w.x, 1.55, w.z], target: x, cam: [camP.x, camP.y, camP.z] }));
    const cur = gz(o.look[i][1]);
    let r = cur;
    if (i > 0) { const prev = gz(o.look[i - 1][1]); const k = 0.5 - 0.5 * Math.cos(Math.PI * Math.max(0, Math.min(1, (t - o.look[i][0]) / (5 * F30)))); r = { turn: prev.turn + (cur.turn - prev.turn) * k, look: prev.look + (cur.look - prev.look) * k, lookY: prev.lookY + (cur.lookY - prev.lookY) * k, tilt: prev.tilt + (cur.tilt - prev.tilt) * k }; }
    pose.turn = r.turn; pose.look = r.look; pose.lookY = r.lookY; pose.tilt = r.tilt;
    cap.draw(pose as never);
  };
  const newsW = (): N3 => [DESK.x - 0.1 + OFF.bridge.x, TOP + 0.02, DESK.z + 0.02 + OFF.bridge.z];
  const bookW = (): N3 => [DESK.x + 0.4 + OFF.bridge.x, TOP + 0.05, DESK.z + 0.02 + OFF.bridge.z];
  {
    const a = T.no, b = T.safety;
    const rig = makeRig([
      { t0: a, t1: 57.5, cls: 'decay', a: pp([DESK.x - 0.1, 1.05, DESK.z - 0.3], [0.5, 0.15, 3.0], 58), b: pp([DESK.x - 0.1, 1.05, DESK.z - 0.2], [0.35, 0.2, 2.3], 54) },
      { t0: 57.5, t1: 59.0, cls: 'bell', a: pp([DESK.x - 0.1, 1.05, DESK.z - 0.2], [0.35, 0.2, 2.3], 54), b: pp([DESK.x - 0.2, 1.0, DESK.z - 0.1], [0.1, 0.55, 1.6], 52, 2) },
      { t0: 59.0, t1: b, cls: 'ramp', a: pp([DESK.x - 0.2, 1.0, DESK.z - 0.1], [0.1, 0.55, 1.6], 52, 2), b: pp([DESK.x - 0.2, 0.92, DESK.z - 0.05], [0.2, 0.6, 1.3], 50, 3) },
    ], a, b, { off: OFF.bridge, aperture: 0.12, whipOut: 1, clampY: 0.5 });
    out.push({ a, b, scene: 'bridge', dissolve: true, rig: (_f, t) => rig(t), act: (f, t) => deskAct(t, { face: 'cold', mouth: 'flat', look: [[0, 'cam'], [57.2, newsW()]], showBook: false, showNews: true }) });
  }
  // ================ E4 "and the safety laws that protect your cruise ship today never even written": the rule book with blank pages (decay, drift)
  {
    const a = T.safety, b = T.end + 1;
    const rig = makeRig([
      { t0: a, t1: 61.4, cls: 'decay', a: pp([DESK.x + 0.3, 1.0, DESK.z - 0.2], [0.2, 0.5, 2.3], 56), b: pp([DESK.x + 0.32, 1.02, DESK.z - 0.1], [0.1, 0.55, 1.6], 52, -1) },
      { t0: 61.4, t1: b, cls: 'drift', a: pp([DESK.x + 0.32, 1.02, DESK.z - 0.1], [0.1, 0.55, 1.6], 52, -1), b: pp([DESK.x + 0.34, 0.92, DESK.z - 0.08], [0.05, 0.55, 1.4], 50, -1.5) },
    ], a, b, { off: OFF.bridge, aperture: 0.1, whipIn: 1, clampY: 0.5 });
    out.push({ a, b, scene: 'bridge', dissolve: true, rig: (_f, t) => rig(t), act: (f, t) => deskAct(t, { face: 'smug', mouth: 'smirk', look: [[0, bookW()], [62.0, 'cam']], showBook: true, showNews: true }) });
  }
  void at; void V;
  return out;
}
