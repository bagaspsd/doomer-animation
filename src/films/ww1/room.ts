// WW1 EPISODE: THE 2026 ROOM SET + TIME PORTAL (scenes 1 and 4). A grounded, cel-shaded modern bedroom/den built on the interiors kit
// (src/engine/kit/interiors*.ts) with hand-built props: desk + monitor + keyboard, bed, bookshelf, window with a dusk city, rug, plants,
// headphones, lamp, sneakers, string lights and a WALL OF FRAMES. Physical props only: every symbol is an object (a poster, a phone screen, a plaque).
//
// ============================== API ==============================
//   import { buildRoom, ROOM_SPOTS, shotCamera, portalOpen, applyRoomLight, ROOM_ANCHORS } from './room';
//   const set = buildRoom('normal' | 'altered');   // scene 1 = 'normal' (modern posters/photos), scene 4 = 'altered' (gilded ROYAL PORTRAITS, crown bust, crown, globe)
//   scene.add(set.group);  core.collect(scene);     // once. set.group holds the (baked) room + portal + phone: all positions are in ROOM coordinates, set.group sits at 0,0,0
//   // per frame, t = seconds:
//   const ps = portalOpen(tZap, t, { openDur: 0.8, hold: 2.5, closeDur: 0.6, mode: 'in' | 'out' });   // pure function of t: { amp, scale, flash, closing, mode }
//   set.update(t, ps);                              // room animators (lamp flicker, string-light twinkle, screens, phone pulse) + the portal pose + portal point light
//   applyRoomLight(rig, set);                       // rig = new InteriorRig(scene): hemisphere + warm key through the window (call every frame)
//   const cam = shotCamera('wide', u);              // u = 0..1 within the shot: { pos, tgt, fov, roll }; eased push-in, see ROOM_SPOTS
//   core.view(scene, 1, { clear: set.clear(), ink: set.mood.ink, inkFar: 60, bloom: set.mood.bloom, bloomThreshold: set.mood.bloomThr, focus, aperture });
//   core.finish({ ...DEFAULT_GRADE, ...set.mood.grade });
//
//   set.phone      : { group, setPulse(t) }  the PHONE prop (propped on the desk stand; maps app, screen painted on its own texture; 'nogps' | 'gps' | 'lock'). buildPhone(state) to make another.
//   set.portal     : the portal (src/films/ww1/room_portal.ts): its group is already at ROOM_ANCHORS.portal, facing the camera side. portal.apply(t, state) is called by set.update.
//   set.anchors    : ROOM_ANCHORS (room coordinates, metres): stand (floor spot for the Time Traveler, in front of the portal), standOut (floor spot where he steps out in
//                    scene 4), watch (the wrist height when he taps the watch), portal (ring centre), phone (screen centre), desk, chair.
//   set.mood.tint  : the colour for the 2D characters' tint (StumbleActor colorMat uTint); room light = warm key + cool fill, like the titanic2 sets.
// Call installToonLighting() / installSoftShadows(12) and core.setPost({...POST_PRESETS.rich, lut: makeLUT(LUT_PRESETS.split)}) once, like film_scratch.ts does (see room_demo.ts).
// Characters are NOT built here (src/films/ww1/cast.ts): place them at set.anchors.stand and aim the camera with ROOM_SPOTS.
import * as THREE from 'three';
import { addLamp, InteriorRig, MOODS, Room, V } from '../../engine/kit/interiors';
import type { Mood } from '../../engine/kit/interiors';
import { ITEMS } from '../../engine/kit/interiors_items';
import { bake, emissive, glow, noInk, picturePlane, rngf, wbox, wcyl, wlathe, wsph, wtor, wtube } from '../../engine/kit/interiors_geo';
import { makeRealLib, paintMat } from '../../engine/kit/interiors_tex';
import type { MaterialLib } from '../../engine/kit/interiors_tex';
import { easeInOutSine } from '../../engine/util';
import { asMat, crestTex, keyboardTex, monitorTex, phoneTex, plaqueTex, printTex, pulseTex, royalTex } from './room_art';
import type { PhoneState, PrintKind, RoyalKind } from './room_art';
import { buildPortal, portalOpen } from './room_portal';
import type { Portal, PortalState } from './room_portal';
import { canvasTex } from '../../engine/kit/interiors_geo';

export { portalOpen, buildPortal };
export type { PortalState, Portal, PhoneState };
export type RoomVariant = 'normal' | 'altered';

// ------------------------------------------------------------------ layout (room coordinates: x right, y up, z toward the camera; the front wall is open)
const W = 4.8, D = 4.4, H = 2.7; // x -2.4..2.4, z -2.2..2.2
const DESK = { x: -0.7, z: -1.84, w: 1.4, d: 0.7, top: 0.75 };
const GAL = { x: 1.3 }; // the wall of frames on the back wall, centre x
const PH_LEAN = 0.42, PH = { x: DESK.x - 0.42, z: DESK.z + 0.2, y: DESK.top + 0.075 * Math.cos(PH_LEAN) + 0.012 }; // the phone on its stand
export const ROOM_ANCHORS = {
  stand: V(0.35, 0, 0.3),
  standOut: V(1.0, 0, -0.1),
  watch: V(0.5, 1.0, 0.55),
  portal: V(0.95, 1.12, -1.15),
  phone: V(PH.x, PH.y + 0.005, PH.z),
  desk: V(DESK.x, DESK.top, DESK.z),
  chair: V(-0.55, 0, -1.0),
};

// ------------------------------------------------------------------ camera spots (recommended shots, room coordinates)
export interface Spot { name: string; pos: [number, number, number]; tgt: [number, number, number]; fov: number; posEnd?: [number, number, number]; tgtEnd?: [number, number, number]; fovEnd?: number; roll?: number; rollEnd?: number; note: string }
export const ROOM_SPOTS: Record<'wide' | 'desk' | 'watch' | 'phone' | 'portal' | 'wall', Spot> = {
  wide: { name: 'wide push-in', pos: [0.45, 2.15, 5.4], tgt: [0.4, 0.6, -1.5], fov: 54, posEnd: [0.45, 2.0, 4.5], tgtEnd: [0.4, 0.6, -1.5], fovEnd: 52, note: 'high wide: the ceiling is cropped to a thin strip; whole room, window + desk + frames; slow push, ~3 s; the Time Traveler stands at anchors.stand' },
  desk: { name: 'medium on the desk', pos: [-0.2, 1.3, 0.95], tgt: [-0.7, 0.98, -1.85], fov: 50, posEnd: [-0.35, 1.25, 0.55], tgtEnd: [-0.7, 0.98, -1.85], fovEnd: 48, note: 'monitor, keyboard, lamp, headphones, phone; drift in' },
  watch: { name: 'close on the watch tap', pos: [-0.05, 1.2, 1.5], tgt: [0.5, 1.0, 0.55], fov: 38, posEnd: [0.1, 1.15, 1.25], tgtEnd: [0.5, 1.0, 0.55], fovEnd: 36, note: 'wrist at anchors.watch; the portal (anchors.portal) glows in the background and spills light on the wall' },
  phone: { name: 'close on the phone', pos: [PH.x + 0.2, PH.y + 0.26, PH.z + 0.62], tgt: [PH.x, PH.y + 0.0, PH.z], fov: 28, posEnd: [PH.x + 0.1, PH.y + 0.22, PH.z + 0.5], tgtEnd: [PH.x, PH.y + 0.0, PH.z], fovEnd: 25, note: 'phone screen (No GPS signal) fills the frame; rack focus from the foreground edge to the screen' },
  portal: { name: 'portal wide', pos: [-0.1, 1.5, 3.6], tgt: [0.8, 1.0, -1.0], fov: 66, posEnd: [0.2, 1.45, 3.1], tgtEnd: [0.9, 1.0, -1.0], fovEnd: 62, note: 'the ring opens beside the Time Traveler; the light pulse washes the rug and the gallery wall' },
  wall: { name: 'crane to the wall of portraits', pos: [0.9, 1.1, 2.3], tgt: [1.4, 1.35, -2.0], fov: 56, posEnd: [1.15, 1.5, 1.8], tgtEnd: [1.4, 1.5, -2.0], fovEnd: 52, note: 'gilded royal portraits on the back wall (altered variant), a crane rise' },
};
/** the camera of a shot at u in 0..1 (an eased slow drift from the spot's start to its end) */
export function shotCamera(name: keyof typeof ROOM_SPOTS, u: number) {
  const s = ROOM_SPOTS[name], e = easeInOutSine(Math.max(0, Math.min(1, u)));
  const mix = (a: [number, number, number], b?: [number, number, number]) => V(...a).lerp(V(...(b ?? a)), e);
  return { pos: mix(s.pos, s.posEnd), tgt: mix(s.tgt, s.tgtEnd), fov: s.fov + ((s.fovEnd ?? s.fov) - s.fov) * e, roll: ((s.roll ?? 0) + ((s.rollEnd ?? s.roll ?? 0) - (s.roll ?? 0)) * e) * (Math.PI / 180), name: s.name };
}

// ------------------------------------------------------------------ mood (warm window key, cool violet fill)
const MOOD_NORMAL: Mood = { name: 'room2026', hemiSky: '#98a6e0', hemiGround: '#9a8070', hemi: 0.95, keyColor: '#ffb66e', key: 2.5, keyDir: V(0.28, 0.38, -1).normalize(), fog: '#6a6490', fogD: 0.003, clear: '#2a2450', ink: 0.78, bloom: 0.3, bloomThr: 1.05, grade: { exposure: 0.92, sat: 1.12, contrast: 1.1, lift: 0.05, liftTint: [0.85, 0.75, 1.2] }, tint: [1.0, 0.96, 0.98] };
const MOOD_ALTERED: Mood = { ...MOOD_NORMAL, name: 'room2026-altered', keyColor: '#ffc27a', hemiSky: '#9a90dc', grade: { ...MOOD_NORMAL.grade, sat: 1.15 }, tint: [1.03, 0.97, 0.95] };
export function applyRoomLight(rig: InteriorRig, set: RoomSet, keyScale = 1) {
  rig.apply(set.mood, V(0, 1.0, 0), 5.2, keyScale);
}

// ------------------------------------------------------------------ floor: boards 15 cm wide, 60 cm long, staggered, thin dark joints, quiet grain (1.2 m repeat)
function plankMat() {
  const tex = canvasTex(1024, 1024, (g, Wd) => {
    const rows = 8, rh = Wd / rows, r = rngf(9);
    for (let i = 0; i < rows; i++) {
      const off = (i % 2) * (Wd / 4) + (i % 3) * 20; // stagger
      for (let k = -1; k < 3; k++) {
        const x = off + k * (Wd / 2), l = 0.93 + r() * 0.1;
        const v = (r() - 0.5) * 16, base = `rgb(${218 + v},${170 + v},${112 + v})`;
        g.fillStyle = base; g.fillRect(x, i * rh, Wd / 2, rh);
        g.strokeStyle = 'rgba(150,100,55,0.16)'; g.lineWidth = 1.4;
        for (let q = 0; q < 5; q++) { const y = i * rh + 8 + r() * (rh - 16); g.beginPath(); g.moveTo(x + 6, y); g.bezierCurveTo(x + Wd / 6, y + (r() - 0.5) * 6, x + Wd / 3, y + (r() - 0.5) * 6, x + Wd / 2 * l - 6, y + (r() - 0.5) * 4); g.stroke(); }
        g.fillStyle = 'rgba(120,76,40,0.55)'; g.fillRect(x, i * rh, 2, rh); // end joint
      }
      g.fillStyle = 'rgba(120,76,40,0.55)'; g.fillRect(0, i * rh, Wd, 2); // long joint
    }
  });
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.anisotropy = 16;
  return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.75 });
}
// ------------------------------------------------------------------ small helpers
const P = (c: string, rough = 0.6, metal = 0) => paintMat(c, { rough, metal });
const noCast = { cast: false };
function ctxOf(room: Room, r: () => number) { return { r, lib: room.lib, animate: (f: (t: number) => void) => room.animate(f) }; }
const rot = <T extends THREE.Object3D>(o: T, x = 0, y = 0, z = 0) => { o.rotation.set(x, y, z); return o; };

/** a rounded-corner slab (w x h in XY, thickness d in Z, corner radius r, small bevel): upholstery, cushions */
function rbox(w: number, h: number, d: number, r: number, mat: THREE.Material, x = 0, y = 0, z = 0, parent?: THREE.Object3D) {
  const sh = new THREE.Shape(); const x0 = -w / 2, y0 = -h / 2;
  sh.moveTo(x0 + r, y0); sh.lineTo(x0 + w - r, y0); sh.quadraticCurveTo(x0 + w, y0, x0 + w, y0 + r); sh.lineTo(x0 + w, y0 + h - r); sh.quadraticCurveTo(x0 + w, y0 + h, x0 + w - r, y0 + h); sh.lineTo(x0 + r, y0 + h); sh.quadraticCurveTo(x0, y0 + h, x0, y0 + h - r); sh.lineTo(x0, y0 + r); sh.quadraticCurveTo(x0, y0, x0 + r, y0);
  const g = new THREE.ExtrudeGeometry(sh, { depth: Math.max(0.002, d - 0.03), bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.015, bevelSegments: 3, curveSegments: 8 });
  g.translate(0, 0, -(d - 0.03) / 2);
  const m = new THREE.Mesh(g, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; parent?.add(m); return m;
}
// ------------------------------------------------------------------ frames (physical, with depth)
function modernFrame(w: number, h: number, tex: THREE.Texture, color: string, matW = 0.035) {
  const g = new THREE.Group(); // origin: bottom centre of the outer frame, back at z = 0
  const b = 0.024, dp = 0.032, fm = P(color, 0.5, 0.05);
  wbox(w + 2 * b, b, dp, fm, 0, b / 2, dp / 2, g); wbox(w + 2 * b, b, dp, fm, 0, h + b * 1.5, dp / 2, g);
  wbox(b, h, dp, fm, -(w / 2 + b / 2), b + h / 2, dp / 2, g); wbox(b, h, dp, fm, w / 2 + b / 2, b + h / 2, dp / 2, g);
  wbox(w, h, 0.01, P('#f3efe6', 0.9), 0, b + h / 2, 0.006, g, noCast); // mat board
  const pic = picturePlane(w - 2 * matW, h - 2 * matW, (q, Wd, Hd) => { q.drawImage((tex.image as HTMLCanvasElement), 0, 0, Wd, Hd); }, 512, { rough: 0.55 });
  pic.position.set(0, b + h / 2, 0.0125); g.add(pic);
  g.userData.w = w + 2 * b; g.userData.h = h + 2 * b;
  return g;
}
const GILT = { hi: '#f7e6a4', mid: '#e6c36a', lo: '#b8903e' };
const GBORDER = 0.04 + 0.022 + 0.014; // total moulding width of a gilded frame
function giltFrame(w: number, h: number, tex: THREE.Texture, label: string, crest = false) {
  const g = new THREE.Group();
  const gp = (c: string, e: string) => paintMat(c, { rough: 0.4, metal: 0.15, emissive: e, ei: 0.5 });
  const hi = gp(GILT.hi, '#6a5018'), mid = gp(GILT.mid, '#5a4012'), lo = gp(GILT.lo, '#3a2808');
  const r1 = 0.04, r2 = 0.022, r3 = 0.014; // outer rail, step, inner lip
  const tw = w + 2 * (r2 + r3), th = h + 2 * (r2 + r3); // opening of the rail
  // moulding bars with a sloped inner face (trapezoid cross-section): the faces then point toward the room, not down, so a camera below the frame no longer sees dark
  // underside faces (that was the black band along the top inner edge), and no coplanar boxes overlap (the jaggies)
  const bar = (len: number, bw: number, d: number, mat: THREE.Material, pos: [number, number, number], dirU: THREE.Vector3, dirL: THREE.Vector3) => {
    const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.lineTo(bw, 0); sh.lineTo(bw * 0.4, d); sh.lineTo(0, d); sh.closePath();
    const geo = new THREE.ExtrudeGeometry(sh, { depth: len, bevelEnabled: false }); geo.translate(0, 0, -len / 2);
    geo.applyMatrix4(new THREE.Matrix4().makeBasis(dirU, V(0, 0, 1), dirL));
    const m = new THREE.Mesh(geo, mat); m.position.set(...pos); m.castShadow = false; m.receiveShadow = false; g.add(m);
  };
  const strip = (ww: number, hh: number, bw: number, dp: number, mat: THREE.Material, _z: number) => {
    bar(ww, bw, dp, mat, [0, hh, 0], V(0, -1, 0), V(-1, 0, 0)); bar(ww, bw, dp, mat, [0, 0, 0], V(0, 1, 0), V(1, 0, 0));
    bar(hh, bw, dp, mat, [-ww / 2, hh / 2, 0], V(1, 0, 0), V(0, -1, 0)); bar(hh, bw, dp, mat, [ww / 2, hh / 2, 0], V(-1, 0, 0), V(0, 1, 0));
  };
  const OW = tw + 2 * r1, OH = th + 2 * r1;
  strip(OW, OH, r1, 0.03, hi, 0.015);
  strip(OW - 2 * r1 + 0.01, OH - 2 * r1 + 0.01, r2, 0.022, mid, 0.011);
  strip(OW - 2 * (r1 + r2) + 0.016, OH - 2 * (r1 + r2) + 0.016, r3, 0.014, lo, 0.007);
  for (const sx of [-1, 1]) for (const sy of [0, 1]) { wbox(r1 * 1.3, r1 * 1.3, 0.04, hi, sx * (OW / 2 - r1 * 0.65), sy ? OH - r1 * 0.65 : r1 * 0.65, 0.026, g); wsph(r1 * 0.3, mid, sx * (OW / 2 - r1 * 0.65), sy ? OH - r1 * 0.65 : r1 * 0.65, 0.042, g, noCast, 12, 8); }
  if (crest) { // a scallop crest on top
    const c = wcyl(OW * 0.16, OW * 0.16, 0.016, hi, 0, OH + 0.0, 0.01, 20, g); c.rotation.x = Math.PI / 2; c.scale.set(1, 1, 0.5);
    wsph(0.022, hi, 0, OH + 0.075, 0.03, g, noCast, 10, 8);
  }
  // the canvas, recessed
  const cv = new THREE.Mesh(new THREE.PlaneGeometry(w, h), asMat(tex, { rough: 0.6, emissive: 0.3 }));
  cv.position.set(0, OH / 2, 0.0135); cv.receiveShadow = false; g.add(cv);
  wbox(OW, OH, 0.006, P('#b8903e', 0.9), 0, OH / 2, 0.003, g, noCast);
  // brass nameplate on the bottom rail
  const pl = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.03, 0.012), [P('#b4852c', 0.4, 0.4), P('#b4852c', 0.4, 0.4), P('#b4852c', 0.4, 0.4), P('#b4852c', 0.4, 0.4), asMat(plaqueTex(label), { rough: 0.4 }), P('#b4852c', 0.4, 0.4)]);
  pl.position.set(0, r1 / 2, 0.038); pl.castShadow = true; g.add(pl);
  g.userData.w = OW; g.userData.h = OH + (crest ? 0.09 : 0);
  return g;
}

// ------------------------------------------------------------------ props
function crownProp(): THREE.Group {
  const g = new THREE.Group();
  const gold = P('#e0b040', 0.32, 0.55), dark = P('#b07f22', 0.4, 0.5);
  wcyl(0.062, 0.058, 0.05, gold, 0, 0.025, 0, 24, g);
  wtor(0.06, 0.007, dark, 0, 0.052, 0, g, noCast, 24).rotation.x = Math.PI / 2;
  wtor(0.06, 0.007, dark, 0, 0.0, 0, g, noCast, 24).rotation.x = Math.PI / 2;
  const jc = ['#d02a3e', '#2a6fd0', '#2fa862'];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2, x = Math.cos(a), z = Math.sin(a);
    const sp = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.05, 8), gold); sp.position.set(x * 0.06, 0.075, z * 0.06); sp.castShadow = true; g.add(sp);
    wsph(0.008, P('#fff6dc', 0.3), x * 0.06, 0.103, z * 0.06, g, noCast, 8, 6);
    if (i % 2 === 0) wsph(0.011, P(jc[(i / 2) % 3], 0.25, 0.1), x * 0.0625, 0.028, z * 0.0625, g, noCast, 8, 6);
  }
  for (const rz of [0, Math.PI / 2]) { const arc = new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.006, 8, 20, Math.PI), gold); arc.rotation.set(0, rz, 0); arc.position.y = 0.054; arc.castShadow = true; g.add(arc); }
  wsph(0.014, gold, 0, 0.118, 0, g, noCast, 10, 8); wbox(0.006, 0.03, 0.006, gold, 0, 0.139, 0, g, noCast); wbox(0.02, 0.006, 0.006, gold, 0, 0.143, 0, g, noCast);
  return g;
}
function bustProp(): THREE.Group {
  const g = new THREE.Group();
  const marble = P('#e9e4ee', 0.5), stone = P('#8a8396', 0.7);
  wbox(0.2, 0.2, 0.2, stone, 0, 0.1, 0, g); wbox(0.23, 0.025, 0.23, stone, 0, 0.21, 0, g);
  const sh = wlathe([[0, 0], [0.11, 0], [0.115, 0.025], [0.085, 0.09], [0.05, 0.12], [0, 0.12]], marble, 0, 0.22, 0, g, {}, 20); sh.scale.set(1.15, 1, 0.7);
  wcyl(0.036, 0.042, 0.07, marble, 0, 0.37, 0, 14, g);
  const head = wsph(0.066, marble, 0, 0.45, 0, g, {}, 18, 14); head.scale.set(0.85, 1.12, 0.95);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.035, 6), marble); nose.rotation.x = Math.PI / 2; nose.position.set(0, 0.445, 0.064); g.add(nose);
  for (const s of [-1, 1]) wsph(0.011, P('#cfc8d8', 0.6), s * 0.027, 0.462, 0.058, g, noCast, 6, 5);
  const c = crownProp(); c.position.y = 0.49; c.scale.setScalar(0.95); g.add(c);
  return g;
}
function sneaker(col: string, accent: string): THREE.Group {
  const g = new THREE.Group();
  const s = new THREE.Shape();
  s.moveTo(0, 0.03); s.lineTo(0.29, 0.03); s.quadraticCurveTo(0.315, 0.045, 0.305, 0.075); s.quadraticCurveTo(0.26, 0.105, 0.2, 0.115); s.lineTo(0.15, 0.165); s.quadraticCurveTo(0.08, 0.19, 0.03, 0.17); s.quadraticCurveTo(-0.005, 0.12, 0, 0.03);
  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.085, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2, curveSegments: 14 });
  geo.translate(-0.15, 0, -0.0425);
  const upper = new THREE.Mesh(geo, P(col, 0.7)); upper.castShadow = upper.receiveShadow = true; g.add(upper);
  const sole = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.036, 0.11), P('#f4f1ea', 0.8)); sole.position.set(0.0, 0.016, 0); g.add(sole);
  wbox(0.34, 0.012, 0.114, P(accent, 0.6), 0, 0.034, 0, g, noCast);
  for (let i = 0; i < 3; i++) wbox(0.012, 0.012, 0.09, P('#f4f1ea', 0.9), 0.02 + i * 0.045, 0.145 - i * 0.012, 0, g, noCast).rotation.z = 0.5;
  wbox(0.08, 0.05, 0.1, P(accent, 0.7), -0.12, 0.07, 0, g, noCast); // heel tab
  wsph(0.045, P('#f4f1ea', 0.8), 0.13, 0.06, 0, g, noCast, 10, 8).scale.set(1.2, 0.8, 1.05); // toe cap
  return g;
}
function succulent(): THREE.Group {
  const g = new THREE.Group();
  wcyl(0.045, 0.035, 0.07, P('#f1eee8', 0.5), 0, 0.035, 0, 16, g);
  for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.283, ring = i < 6 ? 1 : 0.55; const l = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.075, 6), P(i % 2 ? '#3fa86a' : '#58c080', 0.5)); l.position.set(Math.cos(a) * 0.026 * ring, 0.1, Math.sin(a) * 0.026 * ring); l.rotation.set(Math.sin(a) * 0.7 * ring, 0, -Math.cos(a) * 0.7 * ring); l.castShadow = true; g.add(l); }
  return g;
}
function mugProp(col: string) {
  const g = new THREE.Group();
  wcyl(0.037, 0.033, 0.085, P(col, 0.35), 0, 0.0425, 0, 16, g);
  wcyl(0.031, 0.031, 0.004, P('#3a2012', 0.3), 0, 0.083, 0, 14, g, noCast);
  wtor(0.024, 0.008, P(col, 0.35), 0.046, 0.045, 0, g, noCast, 10);
  return g;
}
function booksRow(parent: THREE.Object3D, r: () => number, x0: number, x1: number, y: number, z: number, maxH: number, pal: string[]) {
  let x = x0;
  while (x < x1 - 0.03) {
    const bw = 0.022 + r() * 0.03, bh = maxH * (0.62 + r() * 0.38), bd = 0.2 + r() * 0.06;
    if (x + bw > x1) break;
    const lean = r() < 0.07;
    const b = wbox(bw, bh, bd, P(pal[Math.floor(r() * pal.length)], 0.8), x + bw / 2, y + bh / 2, z, parent);
    if (lean) b.rotation.z = 0.18;
    if (r() < 0.5) wbox(bw + 0.002, 0.008, bd + 0.002, P('#f2e9cf', 0.8), x + bw / 2, y + bh * 0.75, z, parent, noCast);
    x += bw + 0.002;
  }
  return x;
}

// ------------------------------------------------------------------ the phone
export interface Phone { group: THREE.Group; state: PhoneState; setPulse(t: number): void; light: THREE.PointLight }
/** a smartphone (7.4 x 15.4 cm): titanium frame, black glass bezel, a glowing screen texture (the maps app). Local frame: screen faces +z, up is +y, origin = body centre. */
export function buildPhone(state: PhoneState = 'nogps'): Phone {
  const g = new THREE.Group();
  const PW = 0.0745, PH = 0.1535, PT = 0.0078, rr = 0.011;
  const rrect = (w: number, h: number, r: number) => { const s = new THREE.Shape(); const x = -w / 2, y = -h / 2; s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h); s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r); s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y); return s; };
  const body = new THREE.Mesh(new THREE.ExtrudeGeometry(rrect(PW, PH, rr), { depth: PT, bevelEnabled: true, bevelSize: 0.0012, bevelThickness: 0.0012, bevelSegments: 2, curveSegments: 10 }), P('#4a4860', 0.6, 0.12));
  body.geometry.translate(0, 0, -PT / 2); body.castShadow = body.receiveShadow = true; g.add(body);
  const glassG = new THREE.ShapeGeometry(rrect(PW - 0.0034, PH - 0.0034, rr - 0.0015), 10);
  const glass = new THREE.Mesh(glassG, P('#07070c', 0.2)); glass.position.z = PT / 2 + 0.0014; g.add(glass);
  // the screen: rounded plane whose UVs follow the plane
  const SW = PW - 0.0075, SH = SW * (2128 / 1024);
  const sg = new THREE.ShapeGeometry(rrect(SW, SH, 0.0085), 10);
  const sp = sg.attributes.position, su = sg.attributes.uv;
  for (let i = 0; i < sp.count; i++) su.setXY(i, sp.getX(i) / SW + 0.5, sp.getY(i) / SH + 0.5);
  const tex = phoneTex(state);
  const smat = new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color().setScalar(state === 'nogps' ? 0.8 : 0.72) }); // self-lit: a screen is not shaded by the room light
  const screen = new THREE.Mesh(sg, smat); screen.position.z = PT / 2 + 0.0017; noInk(screen); screen.receiveShadow = false; g.add(screen);
  // dynamic island + side buttons + a back lens bump
  const pill = new THREE.Mesh(new THREE.ShapeGeometry(rrect(0.0215, 0.0062, 0.0031), 8), new THREE.MeshBasicMaterial({ color: '#030306' })); pill.position.set(0, SH / 2 - 0.0085, PT / 2 + 0.0019); g.add(pill);
  wbox(0.0014, 0.016, 0.003, P('#5c5a72', 0.5, 0.3), PW / 2 + 0.0004, 0.03, 0, g, noCast); wbox(0.0014, 0.02, 0.003, P('#5c5a72', 0.5, 0.3), -PW / 2 - 0.0004, 0.034, 0, g, noCast); wbox(0.0014, 0.02, 0.003, P('#5c5a72', 0.5, 0.3), -PW / 2 - 0.0004, 0.006, 0, g, noCast);
  wbox(0.03, 0.03, 0.003, P('#55536c', 0.4, 0.3), -0.016, PH / 2 - 0.02, -PT / 2 - 0.0015, g, noCast);
  wcyl(0.0065, 0.0065, 0.004, P('#0a0a12', 0.2), -0.023, PH / 2 - 0.0125, -PT / 2 - 0.003, 14, g, noCast).rotation.x = Math.PI / 2;
  wcyl(0.0065, 0.0065, 0.004, P('#0a0a12', 0.2), -0.009, PH / 2 - 0.0125, -PT / 2 - 0.003, 14, g, noCast).rotation.x = Math.PI / 2;
  // dim pulsing ring on the location dot (a quad on the screen: a function of t)
  const ringM = new THREE.MeshBasicMaterial({ map: pulseTex(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.0 });
  const ring = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), ringM); ring.layers.set(1);
  ring.position.set(0, (0.5 - 0.46) * SH, PT / 2 + 0.0026); g.add(ring);
  // screen glow: a faint halo and a small point light that tints the desk
  const halo = glow(state === 'nogps' ? '#9fb4ff' : '#bcd0ff', 0.34, 0.16, 0, 0.01, PT / 2 + 0.01, g);
  const light = new THREE.PointLight(state === 'nogps' ? '#9ab0ff' : '#cfe0ff', 0.25, 0.9, 2); light.position.set(0, 0.03, 0.12); g.add(light);
  const setPulse = (t: number) => {
    const k = 0.5 + 0.5 * Math.sin(t * 2.4);
    ring.scale.setScalar(0.04 + 0.014 * k); ringM.opacity = state === 'nogps' ? 0.55 * (1 - k * 0.6) : 0.35;
    light.intensity = (state === 'nogps' ? 0.25 : 0.3) * (0.9 + 0.1 * Math.sin(t * 1.3));
    (halo.material as THREE.SpriteMaterial).opacity = 0.9 + 0.1 * Math.sin(t * 1.3);
  };
  setPulse(0);
  return { group: g, state, setPulse, light };
}

// ------------------------------------------------------------------ the room
export interface RoomSet {
  group: THREE.Group;
  room: Room;
  variant: RoomVariant;
  mood: Mood;
  portal: Portal;
  phone: Phone;
  anchors: typeof ROOM_ANCHORS;
  /** per-frame update at time t (seconds); ps = the portal's state (portalOpen(...)), default closed */
  update(t: number, ps?: PortalState): void;
  clear(): THREE.Color;
}
export function buildRoom(variant: RoomVariant, o: { seed?: number; lib?: MaterialLib } = {}): RoomSet {
  const seed = o.seed ?? 17;
  const lib0 = o.lib ?? makeRealLib(7);
  const flatCache = new Map<string, { material: THREE.Material; tile: number }>();
  // walls / ceiling / trim are ONE flat painted tone (reference: walls = one tone + a soft light gradient); the kit's plaster blotches read as stains under the ink pass
  const lib: MaterialLib = { get: (name, opts) => { if (name === 'ceilFlat') { const k = 'c' + (opts?.tint ?? ''); if (!flatCache.has(k)) flatCache.set(k, { material: paintMat(opts?.tint ?? '#ddd8e6', { rough: 0.95, emissive: '#8f8ba8', ei: 0.55 }), tile: 1 }); return flatCache.get(k)!; }
    if (name === 'floorPlank') { if (!flatCache.has('floor')) flatCache.set('floor', { material: plankMat(), tile: 1.2 }); return flatCache.get('floor')!; }
    if (name === 'plaster' || name === 'paint') { const k = opts?.tint ?? '#ffffff'; if (!flatCache.has(k)) flatCache.set(k, { material: paintMat(k, { rough: 0.92 }), tile: 1 }); return flatCache.get(k)!; } return lib0.get(name, opts); } };
  const altered = variant === 'altered';
  const room = new Room({
    w: W, d: D, h: H, seed, lightSlots: 5,
    wall: { mat: 'paint', tint: altered ? '#7fb6b4' : '#82b8b8', trim: { mat: 'paint', tint: '#f4efe6' }, base: 0.14, crown: 0.07 },
    walls: { front: false },
    floor: { mat: 'floorPlank' },
    ceiling: { mat: 'ceilFlat', tint: '#dcd7e6' },
    openings: [{ wall: 'back', kind: 'window', x: DESK.x, y: 0.98, w: 1.25, h: 1.4, mullV: 1, mullH: 1, frame: { mat: 'paint', tint: '#f6f1e8' }, beyond: 'city', sill: true }],
  }, lib);
  const r = rngf(seed * 31 + 5);
  const ctx = ctxOf(room, r);
  const item = (name: string, x: number, z: number, yaw = 0, y = 0, sc = 1) => { const ob = ITEMS[name].build(ctx); ob.scale.setScalar(sc); return room.place(ob, x, z, yaw, y, false); };

  // ---- desk (oak top on black steel legs, LED strip under the edge, felt desk mat)
  const desk = new THREE.Group();
  const oak = P('#c4905a', 0.75);
  const steel = P('#26232e', 0.5, 0.3);
  wbox(DESK.w, 0.04, DESK.d, oak, 0, DESK.top - 0.02, 0, desk);
  for (const sx of [-1, 1]) { wbox(0.04, 0.71, DESK.d - 0.06, steel, sx * (DESK.w / 2 - 0.06), 0.355, 0, desk); wbox(0.2, 0.025, DESK.d - 0.06, steel, sx * (DESK.w / 2 - 0.16), 0.0125, 0, desk); }
  wbox(DESK.w - 0.16, 0.2, 0.018, steel, 0, 0.58, -DESK.d / 2 + 0.05, desk);
  wbox(DESK.w - 0.18, 0.012, 0.012, emissive('#9b6bff', 3.0, '#2a1a5a'), 0, 0.705, DESK.d / 2 - 0.03, desk, noCast);
  wbox(0.9, 0.004, 0.36, P('#3a3560', 0.95), 0.0, DESK.top + 0.002, 0.14, desk, noCast); // desk mat
  // monitor
  const mon = new THREE.Group();
  wbox(0.27, 0.012, 0.18, steel, 0, 0.006, 0, mon); wbox(0.045, 0.2, 0.02, steel, 0, 0.11, -0.03, mon);
  wbox(0.74, 0.43, 0.024, P('#17151f', 0.4), 0, 0.37, -0.02, mon);
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.7 * 600 / 1024), new THREE.MeshBasicMaterial({ map: monitorTex(), color: new THREE.Color().setScalar(0.85) })); noInk(scr);
  scr.position.set(0, 0.37, -0.0068); mon.add(scr);
  mon.position.set(0.0, DESK.top, -0.08); desk.add(mon);
  // keyboard, mouse
  wbox(0.43, 0.018, 0.145, P('#e9e6f2', 0.5), 0.0, DESK.top + 0.011, 0.2, desk);
  const kt = new THREE.Mesh(new THREE.PlaneGeometry(0.41, 0.128), asMat(keyboardTex(), { rough: 0.5 })); kt.rotation.x = -Math.PI / 2; kt.position.set(0, DESK.top + 0.0205, 0.2); kt.receiveShadow = true; desk.add(kt);
  const mouse = wsph(0.03, P('#e9e6f2', 0.4), 0.34, DESK.top + 0.014, 0.2, desk, {}, 14, 10); mouse.scale.set(0.8, 0.5, 1.3);
  wbox(0.2, 0.003, 0.18, P('#3a3560', 0.95), 0.34, DESK.top + 0.0045, 0.2, desk, noCast);
  // lamp (articulated arm, warm hood), mug, succulent / globe
  const lamp = new THREE.Group(); const metal = P('#e8e4f0', 0.4, 0.3);
  wcyl(0.07, 0.075, 0.018, metal, 0, 0.009, 0, 20, lamp);
  const arm1 = wbox(0.014, 0.3, 0.014, metal, 0.03, 0.17, 0, lamp); arm1.rotation.z = -0.18;
  const arm2 = wbox(0.014, 0.28, 0.014, metal, 0.11, 0.37, 0, lamp); arm2.rotation.z = 0.95;
  wsph(0.016, metal, 0.015, 0.31, 0, lamp, noCast, 8, 6);
  const hood = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.08, 22, 1, true), new THREE.MeshStandardMaterial({ color: '#f1edf8', roughness: 0.5, side: THREE.DoubleSide, emissive: new THREE.Color('#ffc480'), emissiveIntensity: 0.3 }));
  hood.position.set(0.22, 0.47, 0); hood.rotation.z = Math.PI + 0.25; hood.castShadow = false; lamp.add(hood);
  wsph(0.026, emissive('#ffd9a0', 3.5, '#fff3d6'), 0.222, 0.455, 0, lamp, noCast, 10, 8);
  lamp.position.set(-0.55, DESK.top, -0.22); desk.add(lamp);
  const mug = mugProp('#ff7a6a'); mug.position.set(-0.3, DESK.top, -0.15); desk.add(mug);
  if (altered) { const gl = ITEMS.globe.build(ctx); gl.scale.setScalar(0.62); gl.position.set(0.52, DESK.top, -0.12); desk.add(gl); }
  else { const su = succulent(); su.position.set(0.52, DESK.top, -0.14); desk.add(su); }
  // headphones on a stand
  const hp = new THREE.Group();
  wcyl(0.06, 0.065, 0.012, steel, 0, 0.006, 0, 18, hp); wcyl(0.008, 0.008, 0.25, steel, 0, 0.13, 0, 8, hp);
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.093, 0.011, 8, 28, Math.PI), P('#f1ece4', 0.5)); band.position.set(0, 0.185, 0); band.rotation.z = 0; band.castShadow = true; hp.add(band);
  for (const s of [-1, 1]) { const cup = wcyl(0.05, 0.05, 0.036, P('#f1ece4', 0.45), s * 0.095, 0.185, 0, 22, hp); cup.rotation.z = Math.PI / 2; const cu = wcyl(0.045, 0.042, 0.016, P('#ff7a6a', 0.8), s * 0.0775, 0.185, 0, 20, hp); cu.rotation.z = Math.PI / 2; }
  hp.position.set(0.6, DESK.top, -0.16); hp.rotation.y = -0.3; desk.add(hp);
  room.place(desk, DESK.x, DESK.z, 0, 0, true);
  // ---- chair (gaming chair, turned a little toward the room)
  const chair = new THREE.Group();
  const ch = P('#2a2740', 0.7), acc = P('#9b6bff', 0.6);
  rot(rbox(0.5, 0.48, 0.09, 0.07, ch, 0, 0.47, 0, chair), -Math.PI / 2, 0, 0); // seat
  const back = rbox(0.46, 0.62, 0.09, 0.1, ch, 0, 0.84, 0.25, chair); back.rotation.x = -0.12;
  const head = rbox(0.3, 0.17, 0.08, 0.06, P('#3a3660', 0.7), 0, 1.25, 0.27, chair); head.rotation.x = -0.12;
  const stripe = rbox(0.1, 0.5, 0.02, 0.04, acc, 0, 0.84, 0.3, chair); stripe.rotation.x = -0.12;
  for (const s of [-1, 1]) { rot(rbox(0.07, 0.3, 0.06, 0.03, ch, s * 0.29, 0.66, 0.02, chair), -Math.PI / 2, 0, 0); wbox(0.03, 0.2, 0.03, steel, s * 0.29, 0.56, 0.02, chair); }
  wcyl(0.03, 0.03, 0.3, steel, 0, 0.3, 0, 10, chair);
  for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2 + 0.3; const leg = wbox(0.3, 0.03, 0.045, steel, Math.cos(a) * 0.15, 0.1, Math.sin(a) * 0.15, chair); leg.rotation.y = -a; wsph(0.025, P('#111', 0.6), Math.cos(a) * 0.29, 0.03, Math.sin(a) * 0.29, chair, noCast, 8, 6); }
  room.place(chair, ROOM_ANCHORS.chair.x, ROOM_ANCHORS.chair.z, Math.PI - 0.5, 0, true);

  // ---- bed along the left wall (head to the back wall)
  const bed = new THREE.Group();
  const bx = -1.95, bz = -1.15;
  const frame = lib.get('pine', { tint: '#d7a566' });
  wbox(0.92, 0.2, 2.0, frame, 0, 0.2, bz, bed);
  wbox(0.96, 0.78, 0.07, P('#40396e', 0.85), 0, 0.58, bz - 1.0 + 0.035, bed);
  wbox(0.9, 0.2, 1.94, P('#ece8f5', 0.9), 0, 0.4, bz + 0.01, bed);
  wbox(0.94, 0.075, 1.38, P(altered ? '#355f9a' : '#2f6aa8', 0.85), 0, 0.538, bz + 0.31, bed);
  for (const s of [-1, 1]) wbox(0.025, 0.26, 1.38, P(altered ? '#355f9a' : '#2f6aa8', 0.85), s * 0.47, 0.41, bz + 0.31, bed);
  wbox(0.94, 0.028, 1.38, P('#e9a88a', 0.85), 0, 0.58, bz + 0.2, bed, noCast); // a coral stripe across the cover
  rot(wcyl(0.05, 0.05, 0.94, P('#f0ecf8', 0.9), 0, 0.565, bz - 0.38, 16, bed), 0, 0, Math.PI / 2); // folded cuff
  for (const [px, a] of [[-0.19, 0.08], [0.2, -0.12]] as [number, number][]) { const pw = wsph(0.15, P('#f4efe4', 0.95), px, 0.58, -1.88, bed, {}, 14, 10); pw.scale.set(1.15, 0.42, 0.85); pw.rotation.y = a; }
  wbox(0.9, 0.04, 0.32, P('#f08a6a', 0.9), 0, 0.575, bz + 0.88, bed, noCast); // throw at the foot
  room.place(bed, bx, 0, 0, 0, true);
  const sn1 = sneaker('#4a7fd0', '#ff7a6a'); sn1.position.set(-1.5, 0, 0.42); sn1.rotation.y = 0.5; room.group.add(sn1);
  const sn2 = sneaker('#4a7fd0', '#ff7a6a'); sn2.position.set(-1.78, 0.0, 0.62); sn2.rotation.set(0, -0.9, 0); sn2.position.y = 0; room.group.add(sn2);
  // beanbag + rug
  const bean = wsph(0.4, P('#f2b24a', 0.95), -1.0, 0.27, 0.45, room.group, {}, 22, 16); bean.scale.set(1, 0.72, 1.05);
  const beanTop = wsph(0.24, P('#f2b24a', 0.95), -1.0, 0.5, 0.45, room.group, {}, 18, 12); beanTop.scale.set(1, 0.7, 1);
  const rugTex = canvasTex(512, 512, (g, Wd) => {
    const cols = ['#f1e3cc', '#2f7d8a', '#e9a88a', '#f1e3cc', '#9b6bff', '#f1e3cc', '#e9b44c', '#2f7d8a'];
    for (let i = 0; i < 8; i++) { g.fillStyle = cols[i]; g.beginPath(); g.arc(Wd / 2, Wd / 2, Wd / 2 - i * 30, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = '#7a4a8a'; for (let i = 0; i < 48; i++) { const a = (i / 48) * 6.283; g.beginPath(); g.arc(Wd / 2 + Math.cos(a) * 205, Wd / 2 + Math.sin(a) * 205, 7, 0, 6.283); g.fill(); }
    g.strokeStyle = '#2f7d8a'; g.lineWidth = 5; for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283; g.beginPath(); g.moveTo(Wd / 2 + Math.cos(a) * 60, Wd / 2 + Math.sin(a) * 60); g.lineTo(Wd / 2 + Math.cos(a) * 140, Wd / 2 + Math.sin(a) * 140); g.stroke(); }
  });
  const rug = new THREE.Mesh(new THREE.CircleGeometry(1.15, 72), asMat(rugTex, { rough: 0.95 })); rug.rotation.x = -Math.PI / 2; rug.position.set(0.55, 0.014, 0.1); rug.receiveShadow = true; room.group.add(rug);
  wcyl(1.15, 1.15, 0.013, P('#d6c7a8', 0.95), 0.55, 0.0065, 0.1, 72, room.group, noCast);

  // ---- bookshelf on the right wall + what stands on it
  const shelf = new THREE.Group();
  const SHW = 1.1, SHH = 1.95, SHD = 0.34;
  const wood = lib.get('pine', { tint: '#b98550' });
  for (const s of [-1, 1]) wbox(0.035, SHH, SHD, wood, s * (SHW / 2 - 0.0175), SHH / 2, 0, shelf);
  wbox(SHW, SHH, 0.015, P('#e9e2f2', 0.9), 0, SHH / 2, -SHD / 2 + 0.0075, shelf);
  wbox(SHW + 0.04, 0.035, SHD + 0.02, wood, 0, SHH + 0.0175, 0, shelf);
  const levels = [0.06, 0.42, 0.78, 1.14, 1.5];
  levels.forEach((y) => wbox(SHW - 0.06, 0.03, SHD - 0.02, wood, 0, y, 0, shelf));
  const pal = ['#d65a3a', '#2e6fb7', '#2f9e5b', '#e0a526', '#7a4aa8', '#e76f51', '#f0e6d0', '#3b7a78', '#c0392b', '#5a5aa0'];
  booksRow(shelf, r, -SHW / 2 + 0.05, SHW * 0.18, 0.075, 0.0, 0.3, pal);
  booksRow(shelf, r, -SHW / 2 + 0.05, SHW / 2 - 0.05, levels[1] + 0.015, 0.0, 0.31, pal);
  const sx0 = booksRow(shelf, r, -SHW / 2 + 0.05, SHW * 0.12, levels[2] + 0.015, 0.0, 0.3, pal);
  booksRow(shelf, r, SHW * 0.08, SHW / 2 - 0.05, levels[3] + 0.015, 0.0, 0.3, pal);
  void sx0;
  // game console + controller on the lower shelf, a tiny rocket model, a trophy, a plant, a mug
  wbox(0.34, 0.07, 0.24, P('#e9e6f2', 0.5), 0.22, 0.1 + 0.035, 0.0, shelf); wbox(0.1, 0.014, 0.06, P('#2a2740', 0.5), 0.22, 0.1 + 0.077, 0.05, shelf);
  const pk = succulent(); pk.scale.setScalar(1.2); pk.position.set(-0.3, levels[3] + 0.015, 0.02); shelf.add(pk);
  const trophy = new THREE.Group(); wcyl(0.04, 0.045, 0.02, P('#4a3a2a', 0.6), 0, 0.01, 0, 12, trophy); wcyl(0.008, 0.008, 0.07, P('#e0b040', 0.3, 0.5), 0, 0.055, 0, 8, trophy); wcyl(0.04, 0.022, 0.07, P('#e0b040', 0.3, 0.5), 0, 0.125, 0, 16, trophy); trophy.position.set(-0.28, levels[2] + 0.015 + 0.0, 0.0); shelf.add(trophy);
  const rk = new THREE.Group(); wcyl(0.018, 0.022, 0.15, P('#f4f1ea', 0.5), 0, 0.085, 0, 12, rk); const nose = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.05, 12), P('#d65a3a', 0.5)); nose.position.y = 0.185; rk.add(nose); for (let i = 0; i < 3; i++) { const f = wbox(0.004, 0.05, 0.035, P('#d65a3a', 0.5), Math.cos(i * 2.09) * 0.03, 0.03, Math.sin(i * 2.09) * 0.03, rk); f.rotation.y = -i * 2.09; } rk.position.set(0.1, levels[2] + 0.015, 0.02); shelf.add(rk);
  const mg = mugProp('#f2b24a'); mg.position.set(0.35, levels[3] + 0.015, 0.0); shelf.add(mg);
  if (altered) {
    const bust = bustProp(); bust.position.set(0.0, SHH + 0.035, 0.0); bust.scale.setScalar(0.85); shelf.add(bust); // crown-topped bust on top
    const cr = crownProp(); cr.scale.setScalar(1.15);
    const cush = wlathe([[0, 0], [0.09, 0], [0.1, 0.02], [0.085, 0.05], [0, 0.055]], P('#8a1f2e', 0.9), 0, 0, 0, shelf, {}, 18); cush.position.set(0.28, levels[4] + 0.015, 0.0);
    wtor(0.098, 0.004, P('#e0b040', 0.4, 0.5), 0.28, levels[4] + 0.02, 0, shelf, noCast, 24).rotation.x = Math.PI / 2;
    cr.position.set(0.28, levels[4] + 0.015 + 0.045, 0.0); shelf.add(cr);
    const gl = ITEMS.globe.build(ctx); gl.scale.setScalar(0.8); gl.position.set(-0.28, levels[4] + 0.015, 0.0); shelf.add(gl);
  } else {
    const gm = new THREE.Group(); wbox(0.2, 0.22, 0.14, P('#2a2740', 0.5), 0, 0.11, 0, gm); wbox(0.16, 0.14, 0.01, P('#5ee8ff', 0.4), 0, 0.12, 0.076, gm, noCast); gm.position.set(0.28, levels[4] + 0.015, 0.0); shelf.add(gm); // a little retro monitor
    const bk = succulent(); bk.position.set(-0.28, levels[4] + 0.015, 0.02); shelf.add(bk);
  }
  room.place(shelf, 2.4 - SHD / 2 - 0.01, -0.35, -Math.PI / 2, 0, true);
  // big plant in the back-right corner
  { // leafy floor plant (pot + stems + flattened-sphere leaves, two greens)
    const pl = new THREE.Group();
    wlathe([[0, 0], [0.13, 0], [0.17, 0.26], [0.185, 0.28], [0.185, 0.31], [0.15, 0.31], [0.14, 0.28]], P('#f1ece0', 0.6), 0, 0, 0, pl, {}, 22);
    wcyl(0.14, 0.14, 0.02, P('#3a2412', 0.9), 0, 0.3, 0, 16, pl, noCast);
    const rg = rngf(41);
    for (let i = 0; i < 15; i++) {
      const a = (i / 15) * Math.PI * 2 + rg() * 0.4, tl = 0.25 + rg() * 0.5, lean = 0.18 + rg() * 0.5;
      const dir = V(Math.cos(a) * Math.sin(lean), Math.cos(lean), Math.sin(a) * Math.sin(lean));
      const base = V(0, 0.31, 0), tip = base.clone().addScaledVector(dir, tl);
      const st = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.008, tl, 6), P('#3f7a4a', 0.7)); st.position.copy(base).addScaledVector(dir, tl / 2); st.quaternion.setFromUnitVectors(V(0, 1, 0), dir); pl.add(st);
      const lf = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), P(i % 2 ? '#3fae62' : '#58c77a', 0.55)); lf.scale.set(0.06, 0.17, 0.012); lf.position.copy(tip).addScaledVector(dir, 0.1);
      lf.quaternion.setFromUnitVectors(V(0, 1, 0), dir); lf.rotateY(a); lf.rotateX(0.0); lf.castShadow = true; lf.receiveShadow = true; pl.add(lf);
    }
    room.place(pl, 2.2, -1.6, 0.4, 0, true);
  }
  // ---- the wall of frames (same six slots in both variants)
  const slots: { x: number; y: number; w: number; h: number; big?: boolean }[] = [ // OUTER sizes (frame included), centres on the back wall
    { x: GAL.x, y: 1.45, w: 0.56, h: 0.72, big: true },
    { x: GAL.x - 0.64, y: 1.82, w: 0.32, h: 0.44 }, { x: GAL.x + 0.64, y: 1.82, w: 0.32, h: 0.44 },
    { x: GAL.x - 0.64, y: 1.27, w: 0.3, h: 0.38 }, { x: GAL.x + 0.64, y: 1.27, w: 0.3, h: 0.38 },
    { x: GAL.x, y: 0.88, w: 0.46, h: 0.3 },
  ];
  const prints: PrintKind[] = ['arches', 'city', 'synth', 'mountain', 'space', 'beach'];
  const frameCol = ['#1d1a26', '#f3efe6', '#1d1a26', '#c99a62', '#f3efe6', '#1d1a26'];
  const kings: { k: RoyalKind; label: string }[] = [{ k: 'emperor', label: 'EMPEROR' }, { k: 'king', label: 'THE KING' }, { k: 'queen', label: 'THE QUEEN' }, { k: 'tsar', label: 'THE TSAR' }, { k: 'sultan', label: 'THE SULTAN' }, { k: 'king', label: 'KAISER' }];
  slots.forEach((s, i) => {
    if (altered) {
      const kk = kings[i];
      const pw = s.w - 2 * GBORDER, ph = s.h - 2 * GBORDER - (s.big ? 0.0 : 0); // canvas size
      const px = s.big ? 768 : 512;
      const tex = i === 5 ? crestTex(512, Math.round(512 * (ph / pw))) : royalTex(kk.k, px, Math.round(px * (ph / pw)), 3 + i * 2);
      const fr = giltFrame(pw, ph, tex, i === 5 ? 'ROYAL ARMS' : kk.label, !!s.big);
      room.onWall(fr, 'back', s.x, s.y - s.h / 2, 0);
    } else {
      const tex = printTex(prints[i], 512, Math.round(512 * ((s.h - 0.048) / (s.w - 0.048))), 2 + i);
      const fr = modernFrame(s.w - 0.048, s.h - 0.048, tex, frameCol[i]);
      room.onWall(fr, 'back', s.x, s.y - s.h / 2, 0);
    }
  });
  // ---- curtains: two soft drapes (flat cel colour, sine folds) hanging from a rod, tied back at the sides of the window
  { const cm = P(altered ? '#8a2a3c' : '#e8a08e', 0.9), cm2 = P(altered ? '#a53a4c' : '#f2b8a4', 0.9); const wx = DESK.x;
    for (const sd of [-1, 1]) {
      const cw = 0.42, ch = 2.45, geo = new THREE.PlaneGeometry(cw, ch, 24, 1), p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) { const u = p.getX(i) / cw + 0.5; p.setZ(i, 0.045 * Math.sin(u * Math.PI * 2 * 3 + sd) * (0.6 + 0.4 * (0.5 - p.getY(i) / ch))); }
      geo.computeVertexNormals();
      const cur = new THREE.Mesh(geo, sd < 0 ? cm : cm2); cur.material.side = THREE.DoubleSide; cur.position.set(wx + sd * (1.25 / 2 + 0.28), 1.2 + 0.0, -2.2 + 0.1); cur.castShadow = true; room.group.add(cur);
      wbox(0.04, 0.06, 0.06, P('#d9b04a', 0.4, 0.4), wx + sd * (1.25 / 2 + 0.06), 1.1, -2.2 + 0.07, room.group, noCast); // tie-back
    }
    rot(wcyl(0.015, 0.015, 1.95, P('#d9b04a', 0.4, 0.4), wx, 2.43, -2.2 + 0.1, 10, room.group, noCast), 0, 0, Math.PI / 2); }
  // ---- string lights along the back wall top (emissive bulbs + halos, a wire)
  const pts: THREE.Vector3[] = [];
  const bulbMat = emissive('#ffd9a0', 3.2, '#fff1d0');
  const nB = 38;
  for (let i = 0; i <= nB; i++) { const u = i / nB, x = -2.3 + u * 4.6; const sag = 0.11 * Math.sin(((u * 3) % 1) * Math.PI); pts.push(V(x, 2.52 - sag - 0.0, -2.17)); }
  wtube(pts, 0.004, P('#201a2a', 0.8), room.group, { seg: 160, radial: 4, cast: false });
  const twinkle: THREE.Sprite[] = [];
  pts.forEach((p, i) => { if (i % 1 === 0) { wsph(0.015, bulbMat, p.x, p.y - 0.02, p.z + 0.01, room.group, noCast, 8, 6); const gsp = glow('#ffc88a', 0.17, 0.55, p.x, p.y - 0.02, p.z + 0.03, room.group); twinkle.push(gsp); } });
  // ---- lights (real point lights, 5 slots) and the lamp / window glow halos
  room.light(V(-1.27, 1.1, -1.55), '#ffb25a', 2.0, 2.6); // desk lamp
  room.light(V(-0.75, 1.0, -1.9), '#6fd8ff', 0.9, 2.2); // monitor spill
  room.light(V(1.2, 1.55, -1.3), '#ffc27a', 1.1, 2.6); // string lights over the frames
  room.light(V(0.0, 1.5, 1.2), '#aab4ff', 0.9, 5); // cool fill from the open front
  room.light(V(-1.8, 1.4, 0.4), '#ff9a70', 1.0, 3.5); // warm bounce at the bed
  glow('#ffd09a', 0.4, 0.4, -1.0, 1.28, -1.62, room.group); // lamp halo
  glow('#7fe0ff', 0.9, 0.35, -0.7, 1.12, -1.74, room.group); // monitor halo
  // the glowing window: warm sunset spill
  room.animate((t) => { const k = 1 + 0.03 * Math.sin(t * 1.7); for (let i = 0; i < twinkle.length; i++) (twinkle[i].material as THREE.SpriteMaterial).opacity = 0.9 + 0.1 * Math.sin(t * 2.0 + i * 1.7) * k; });

  wbox(W + 0.6, 0.3, 8, room.m(room.spec.floor), 0, -0.153, D / 2 + 0.3 + 4.05, room.group, noCast); // the floor runs on past the open front
  { const cm = room.m(room.spec.ceiling as { mat: string; tint?: string }); wbox(W + 0.6, 0.25, 8, cm, 0, H + 0.125, D / 2 + 0.3 + 4, room.group, noCast); } // the open front: the ceiling runs on, so a high wide shot never sees the void
  { const fx = new THREE.Group(); wcyl(0.3, 0.3, 0.035, P('#efeaf6', 0.6), 0, 0, 0, 36, fx, noCast); wcyl(0.24, 0.24, 0.02, emissive('#fff4dc', 2.2, '#fff4dc'), 0, -0.02, 0, 36, fx, noCast); fx.position.set(0.1, H - 0.02, 0.2); room.group.add(fx); glow('#fff0d0', 1.1, 0.25, 0.1, H - 0.2, 0.2, room.group); } // flush ceiling light
  room.finalize();
  const group = new THREE.Group();
  group.add(room.group);
  // ---- the phone (propped on a stand on the desk, left of the keyboard) and the portal: added after baking so they stay movable
  const phone = buildPhone('nogps');
  const lean = PH_LEAN, px = PH.x, pz = PH.z, py = PH.y;
  const stand = new THREE.Group();
  wbox(0.085, 0.01, 0.07, P('#26232e', 0.6, 0.1), 0, 0.005, 0, stand); wbox(0.085, 0.014, 0.01, P('#26232e', 0.6, 0.1), 0, 0.015, 0.033, stand);
  const rod = wbox(0.06, 0.1, 0.01, P('#26232e', 0.4, 0.3), 0, 0.05, -0.04, stand); rod.rotation.x = -0.9;
  stand.position.set(px, DESK.top, pz + 0.01); group.add(stand);
  phone.group.position.set(px, py - 0.012 + 0.012, pz); phone.group.rotation.x = -lean; group.add(phone.group);
  const portal = buildPortal({ radius: 0.98, centreY: ROOM_ANCHORS.portal.y });
  portal.group.position.copy(ROOM_ANCHORS.portal); portal.group.rotation.y = -0.4; group.add(portal.group);
  const mood = altered ? MOOD_ALTERED : MOOD_NORMAL;
  const closed = portalOpen(1e9, 0);
  return {
    group, room, variant, mood, portal, phone, anchors: ROOM_ANCHORS,
    update(t, ps = closed) { room.update(t); phone.setPulse(t); portal.apply(t, ps); },
    clear: () => new THREE.Color(mood.clear),
  };
}
void MOODS; void addLamp; void bake; void wlathe; void picturePlane;
