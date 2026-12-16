// PART E: the payoff, 52.64 s -> end (scene 'payoff'): the dented liner floating at sunrise, 1500 survivors cheering in a lifeboat,
// "no wreck, no movie" icons crossed out with a red X, and the safety icons dissolving away over a calm sunrise.
// The payoff scene re-uses the open-sea world of the 'ext' scene (sky, ocean, iceberg, ship2) at sunrise and adds its own props (lifeboat, icons, gulls).
import * as THREE from 'three';
import { StumbleActor } from '../../../engine/stumble';
import { costume } from '../../../engine/stumbledraw';
import { wojakSpec } from '../../../engine/wojakdraw';
import { drawChar as drawWojak } from '../../../engine/char/scratch';
import { perform } from '../../../engine/kit/chars';
import { CamState } from '../../../engine/kit/camera';
import { BirdFlock } from '../../../engine/kit/exteriors';
import { V } from '../../../engine/kit/interiors';
import { lifeboat } from '../../../engine/kit/props';
import { easeInOutCubic, easeInOutSine, easeOutBack, remap } from '../../../engine/util';
import { box, cyl, mat, sph, tor } from '../../titanic/kit';
import { at, T } from '../../titanic/times';
import { COSTUMES } from '../costumes';
import { CROWD_COSTUMES, Film, Shot } from '../film_scratch';

const R = (t: number, a: number, b: number) => Math.min(1, Math.max(0, remap(t, a, b)));
const pop = (t: number, t0: number, dur = 0.3, s = 2.2) => (t < t0 ? 0.0001 : Math.max(0.0001, easeOutBack(R(t, t0, t0 + dur), s)));

// ---- the world of the payoff (ext coordinates): the liner sits against the berg, a lifeboat floats off its port bow
const SHIP = { x: 0, z: 99.5 };
const BOAT = { x: -50, z: 99.3 }; // heading east (+x): the crowd faces the lens from the stern, the sun and the liner behind them
const COL = { red: '#e8372c', white: '#fff6e6', orange: '#ff8a1e', navy: '#223a66', brass: '#e8b23a', blue: '#2d78d8', sand: '#e6c27a', dark: '#262a36' };

interface PX {
  g: THREE.Group; // everything the scene adds (visible only in payoff shots)
  kids: StumbleActor[];
  adults: StumbleActor[];
  boat: THREE.Object3D;
  flock: BirdFlock;
  count: THREE.Mesh;
  countCv: HTMLCanvasElement;
  countTex: THREE.CanvasTexture;
  countLast: string;
  wreck: THREE.Group; clap: THREE.Group; clapArm: THREE.Group; xWreck: THREE.Group; xClap: THREE.Group; fish: THREE.Mesh;
  safety: THREE.Group[]; // buoy, vest, boat, radio, bell
}
const X = new WeakMap<Film, PX>();

const flat = (o: THREE.Object3D) => o.traverse((m) => { const q = m as THREE.Mesh; if (q.isMesh) q.castShadow = q.receiveShadow = false; });
const col = (c: string, rough = 0.7) => mat(c, { rough, flat: true });

function mkX(s: number) {
  const g = new THREE.Group();
  const m = mat(COL.red, { rough: 0.5, emissive: '#c01810', ei: 0.35 });
  for (const a of [Math.PI / 4, -Math.PI / 4]) box(s, s * 0.17, 0.12, m, 0, 0, 0, g).rotation.z = a;
  g.visible = false;
  return g;
}

function buildIcons(P: THREE.Group) {
  // wreck-on-the-seabed: a blue sea disc, sand strip, a tilted little liner, bubbles, one fish
  const wreck = new THREE.Group();
  const disc = cyl(0.78, 0.78, 0.14, col(COL.blue, 0.5), 0, 0, 0, 28, wreck);
  disc.rotation.x = Math.PI / 2;
  const rim = tor(0.78, 0.07, col('#173f8a'), 0, 0, 0.0, wreck, 28);
  rim.scale.z = 1.4;
  box(1.3, 0.2, 0.2, col(COL.sand), 0, -0.55, 0.1, wreck).scale.x = 1.0;
  const mini = new THREE.Group();
  box(0.95, 0.2, 0.18, col(COL.dark), 0, 0, 0, mini);
  box(0.55, 0.18, 0.18, col(COL.white), -0.05, 0.19, 0, mini);
  for (let i = 0; i < 2; i++) box(0.1, 0.26, 0.14, col('#f2a93a'), -0.18 + i * 0.2, 0.42, 0, mini);
  mini.rotation.z = 0.55;
  mini.position.set(-0.05, -0.32, 0.14);
  wreck.add(mini);
  for (let i = 0; i < 3; i++) sph(0.06 + i * 0.012, col('#e8f6ff', 0.3), 0.32 + i * 0.1, -0.05 + i * 0.22, 0.13, wreck, 8, 6);
  const fish = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.3, 5), col(COL.orange));
  fish.rotation.z = -Math.PI / 2;
  wreck.add(fish);
  // clapperboard
  const clap = new THREE.Group();
  box(1.5, 1.0, 0.12, col(COL.dark), 0, -0.1, 0, clap);
  for (let i = 0; i < 3; i++) box(1.3, 0.1, 0.14, col('#ffffff'), 0, 0.12 - i * 0.3, 0.01, clap);
  const clapArm = new THREE.Group();
  for (let i = 0; i < 6; i++) box(0.25, 0.26, 0.13, col(i % 2 ? '#ffffff' : COL.dark), 0.125 + i * 0.25, 0.14, 0, clapArm);
  clapArm.position.set(-0.75, 0.46, 0.0);
  clap.add(clapArm);
  const xWreck = mkX(1.9), xClap = mkX(2.0);
  for (const g of [wreck, clap, xWreck, xClap]) { g.visible = false; P.add(g); flat(g); }
  // safety set
  const safety: THREE.Group[] = [];
  const buoy = new THREE.Group();
  tor(0.42, 0.17, col(COL.white), 0, 0, 0, buoy, 24);
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2;
    const b = box(0.2, 0.37, 0.4, col(COL.red), Math.cos(a) * 0.42, Math.sin(a) * 0.42, 0, buoy);
    b.rotation.z = a;
  }
  safety.push(buoy);
  const vest = new THREE.Group();
  box(0.42, 0.9, 0.3, col(COL.orange), -0.27, 0, 0, vest);
  box(0.42, 0.9, 0.3, col(COL.orange), 0.27, 0, 0, vest);
  box(0.5, 0.3, 0.3, col(COL.orange), 0, -0.3, 0, vest);
  box(0.44, 0.08, 0.34, col('#fff3d0'), -0.27, 0.0, 0, vest);
  box(0.44, 0.08, 0.34, col('#fff3d0'), 0.27, 0.0, 0, vest);
  box(0.08, 0.7, 0.32, col('#fff3d0'), 0.0, 0.1, 0, vest);
  const nk = box(0.22, 0.42, 0.32, col(COL.navy), 0, 0.3, 0, vest);
  nk.scale.set(1, 1, 1);
  safety.push(vest);
  const boat = new THREE.Group();
  box(1.5, 0.3, 0.4, col(COL.orange), 0, 0, 0, boat);
  box(1.56, 0.1, 0.44, col(COL.white), 0, 0.2, 0, boat);
  box(1.4, 0.1, 0.1, col(COL.navy), 0, 0.0, 0.2, boat);
  const bw = new THREE.Mesh(new THREE.ConeGeometry(0.21, 0.4, 4), col(COL.orange));
  bw.rotation.set(0, Math.PI / 4, -Math.PI / 2);
  bw.position.set(0.9, 0.0, 0);
  boat.add(bw);
  const bs = new THREE.Mesh(new THREE.ConeGeometry(0.21, 0.4, 4), col(COL.orange));
  bs.rotation.set(0, Math.PI / 4, Math.PI / 2);
  bs.position.set(-0.9, 0.0, 0);
  boat.add(bs);
  box(0.05, 0.4, 0.05, col('#5a3a20'), 0.0, 0.45, 0, boat);
  box(0.4, 0.26, 0.04, col(COL.orange), 0.2, 0.55, 0, boat);
  safety.push(boat);
  const radio = new THREE.Group();
  box(1.0, 0.62, 0.3, col('#3c6b52'), 0, 0, 0, radio);
  cyl(0.2, 0.2, 0.06, col('#1a2a22'), -0.25, 0, 0.17, 20, radio).rotation.x = Math.PI / 2;
  cyl(0.1, 0.1, 0.08, col(COL.brass, 0.4), 0.28, 0.1, 0.17, 14, radio).rotation.x = Math.PI / 2;
  box(0.34, 0.08, 0.08, col(COL.red), 0.28, -0.14, 0.17, radio);
  box(0.04, 0.8, 0.04, col('#cfd4dc', 0.4), 0.38, 0.7, 0, radio).rotation.z = -0.15;
  safety.push(radio);
  const bell = new THREE.Group();
  const prof = [[0.02, 0.5], [0.2, 0.46], [0.3, 0.2], [0.42, -0.1], [0.55, -0.28], [0.5, -0.32]].map((p) => new THREE.Vector2(p[0], p[1]));
  const bm = new THREE.Mesh(new THREE.LatheGeometry(prof, 20), mat(COL.brass, { rough: 0.35, metal: 0.4 }));
  bm.material.side = THREE.DoubleSide;
  bell.add(bm);
  sph(0.1, col('#7a5a1a'), 0, -0.36, 0, bell);
  box(0.9, 0.1, 0.12, col('#6a4a2a'), 0, 0.58, 0, bell);
  sph(0.07, col(COL.brass), 0, 0.6, 0.0, bell);
  safety.push(bell);
  for (const g of safety) { g.visible = false; P.add(g); flat(g); }
  return { wreck, clap, clapArm, xWreck, xClap, fish, safety };
}

function makeCounter() {
  const cv = document.createElement('canvas');
  cv.width = 1024;
  cv.height = 420;
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(3.3, 1.35), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide }));
  m.layers.set(1); // colour only: a clean graphic, no ink
  m.renderOrder = 998;
  m.visible = false;
  return { cv, tex, m };
}
function drawCounter(p: PX, text: string) {
  if (p.countLast === text) return;
  p.countLast = text;
  const c = p.countCv.getContext('2d')!;
  c.clearRect(0, 0, 1024, 420);
  c.font = '900 330px CapSans, Impact, Inter, sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.lineJoin = 'round';
  c.lineWidth = 46;
  c.strokeStyle = '#1b1226';
  c.strokeText(text, 512, 215);
  c.fillStyle = '#ffd23a';
  c.fillText(text, 512, 215);
  c.globalCompositeOperation = 'source-atop';
  const gr = c.createLinearGradient(0, 40, 0, 390);
  gr.addColorStop(0, 'rgba(255,255,255,0.55)');
  gr.addColorStop(0.45, 'rgba(255,255,255,0)');
  gr.addColorStop(1, 'rgba(255,120,30,0.5)');
  c.fillStyle = gr;
  c.fillRect(0, 0, 1024, 420);
  c.globalCompositeOperation = 'source-over';
  p.countTex.needsUpdate = true;
}

export function registerPartE(film: Film): void {
  const g = new THREE.Group();
  g.name = 'payoff';
  const mk = (cos: string) => new StumbleActor(wojakSpec(costume(COSTUMES.captain), 'npc', { costume: cos }), 1.8, { res: 2, drawer: drawWojak });
  const kids: StumbleActor[] = [], adults: StumbleActor[] = [];
  for (const c of ['sailor', 'clerk', 'lady', 'stoker']) { const a = mk(c); kids.push(a); g.add(a.mesh, a.blob); a.hide(); }
  for (const c of ['gentleman', 'lady', 'steward', 'owner', 'sailor', 'stoker']) { const a = mk(c); adults.push(a); g.add(a.mesh, a.blob); a.hide(); }
  // the lifeboat: a big covered-less boat, hull deepened so the gunwale hides the standing survivors' legs
  const lb = lifeboat({ length: 7.0, hull: '#e9573b' });
  const boat = lb.group;
  boat.scale.set(1.25, 1.9, 1.0);
  boat.userData.prop = lb;
  g.add(boat);
  const flock = new BirdFlock(film.kit.env, { count: 9, center: V(-30, 12, 100), radius: 14, speed: 0.1, size: 1.5, color: '#4a2a3c', seed: 3, spread: 8 });
  g.add(flock.mesh);
  const c = makeCounter();
  g.add(c.m);
  const ic = buildIcons(g);
  const p: PX = { g, kids, adults, boat, flock, count: c.m, countCv: c.cv, countTex: c.tex, countLast: '', ...ic };
  X.set(film, p);
  film.scene.add(g);
  const ext = film.scenes.ext!;
  film.scenes.payoff = {
    group: g,
    update: (t, cam, cs) => {
      ext.group.visible = true; // the open sea is shared with the 'ext' scene
      ext.update(t, cam, cs);
      film.kit.ocean!.rings.length = 0;
    },
    light: () => ({
      clear: new THREE.Color(film.kit.env.horizonColour()),
      grade: { ...film.kit.env.gradeFor(), exposure: 1.04, sat: 1.12 },
      ink: 0.5, bloom: 0.32, bloomThr: 0.88, tint: [1.0, 0.94, 0.86], tintStrength: 1,
      post: { haze: { color: [1.0, 0.72, 0.62], density: 0.0009 }, ca: { strength: 0.0001 } },
    }),
  };
}

export function partShotsE(f: Film): Shot[] {
  const self = f;
  const sea = () => self.kit.ocean!;
  const px = () => X.get(self)!;
  const cam = () => self.core.camera;

  // the liner: dented bow against the berg, bobbing on the swell
  const ship = (t: number) => {
    self.berg.group.position.set(0, 0, 140);
    const fp = sea().floatPose(SHIP.x, SHIP.z, t * 0.7, 0, 1, 30, 6);
    self.shipRoot.position.set(SHIP.x, fp.y * 0.6 - 0.42, SHIP.z); // sits deeper: the swell covers the lower hull and its white boot-topping band
    self.shipRoot.rotation.set(-fp.pitch * 0.5, 0.0, -fp.roll * 0.4 + 0.01, 'YXZ');
    self.ship.setFold(0.92);
    self.ship.update(t);
    self.foam.update(t, 0.12, 6); // a wide soft foam line along the waterline
    self.foam.group.position.y = 0.15; // the foam rides at the water surface, not at the (sunk) hull origin
    { // the waterline: a ragged lip of water + foam lapping over the lowest hull, no ink on any of it
      type WL = { grp: THREE.Group; lip: THREE.MeshBasicMaterial[]; geos: { g: THREE.BufferGeometry; sx: number; kind: 'lip' }[] };
      const sf = self as unknown as { __wl2?: WL };
      const NZ = 48, ZH = 19.5; // segments along the ship / outward, half length (m)
      const hw = (z: number) => { // the hull's half beam at the waterline along the ship (same lines as ship2: rounded stern, full beam amidships, pointed bow)
        const tt = Math.max(0, Math.min(1, (z + 18) / 36));
        if (tt < 0.15) return 1.35 + (2.7 - 1.35) * Math.sin(tt / 0.15 * Math.PI * 0.5);
        if (tt < 0.62) return 2.7;
        const u = (tt - 0.62) / 0.38; return 2.7 * Math.pow(Math.max(0, 1 - Math.pow(u, 2.1)), 0.62);
      };
      if (!sf.__wl2) {
        const hash = (x: number, y: number) => { const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return h - Math.floor(h); };
        const vnz = (x: number, y: number) => { const ix = Math.floor(x), iy = Math.floor(y); let fx = x - ix, fy = y - iy; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); const a0 = hash(ix, iy), b0 = hash(ix + 1, iy), c0 = hash(ix, iy + 1), d0 = hash(ix + 1, iy + 1); return a0 + (b0 - a0) * fx + (c0 - a0) * fy + (a0 - b0 - c0 + d0) * fx * fy; };
        // the water lip: a wave-topped band hugging the hull bottom, glare-coloured, broken foam on its crest, a few dark ripple streaks inside
        const LW = 1024, LH = 128;
        const lc = document.createElement('canvas'); lc.width = LW; lc.height = LH;
        { const g2 = lc.getContext('2d')!; const im = g2.createImageData(LW, LH);
          for (let x = 0; x < LW; x++) {
            const wave = 0.42 + 0.14 * Math.sin(x * 0.031 + 1.1) + 0.10 * Math.sin(x * 0.083 + 2.3) + 0.06 * Math.sin(x * 0.19 + 4.1) + 0.28 * (vnz(x * 0.11, 4.4) - 0.5);
            const top = LH - 8 - wave * 70; // crest row
            for (let y = 0; y < LH; y++) {
              const k = (y * LW + x) * 4;
              const d = y - top; // < 0 above the crest
              let a = Math.max(0, Math.min(1, d / 7)); a = a * a * (3 - 2 * a); // soft crest edge
              a *= 0.95;
              if (y > LH - 14) a *= Math.max(0, 1 - (y - (LH - 14)) / 14); // fade into the real water below
              const foam = d > -1 && d < 11 ? Math.max(0, vnz(x * 0.2, 9.7) - 0.40) * 2.0 * (1 - d / 11) : 0; // broken foam on the crest
              const streak = vnz(x * 0.045, y * 0.35) * 0.5 + vnz(x * 0.12, y * 0.8) * 0.5; // glare-water variation inside the band
              const lum = Math.min(1, 0.70 + streak * 0.28 + foam * 0.45);
              im.data[k] = im.data[k + 1] = im.data[k + 2] = Math.round(255 * lum); im.data[k + 3] = Math.round(a * 255);
            }
          }
          g2.putImageData(im, 0, 0); }
        const noInk = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide });
        const grp = new THREE.Group(); const lip: THREE.MeshBasicMaterial[] = []; const geos: WL['geos'] = [];
        const mkGeo = (nu: number, nv: number, swap = false) => { // a (nu+1) x (nv+1) vertex grid, u across (0..1), v along; positions are filled per frame
          const g3 = new THREE.BufferGeometry(); g3.setAttribute('position', new THREE.BufferAttribute(new Float32Array((nu + 1) * (nv + 1) * 3), 3));
          const uv = new Float32Array((nu + 1) * (nv + 1) * 2); const idx: number[] = [];
          for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const q = j * (nu + 1) + i; if (swap) { uv[q * 2] = j / nv; uv[q * 2 + 1] = i / nu; } else { uv[q * 2] = i / nu; uv[q * 2 + 1] = j / nv; } }
          for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const q = j * (nu + 1) + i; idx.push(q, q + 1, q + nu + 1, q + 1, q + nu + 2, q + nu + 1); }
          g3.setIndex(idx); g3.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return g3;
        };
        for (const sx of [-1, 1]) {
          const lt = new THREE.CanvasTexture(lc); lt.colorSpace = THREE.SRGBColorSpace; lt.wrapS = THREE.RepeatWrapping; lt.repeat.set(1.15, 1);
          const lm = new THREE.MeshBasicMaterial({ map: lt, color: '#ffe0c0', transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false });
          const lg = mkGeo(1, NZ, true); const lq = new THREE.Mesh(lg, lm); lq.frustumCulled = false; lq.userData.normalMaterial = noInk; lq.renderOrder = 4; grp.add(lq); lip.push(lm); geos.push({ g: lg, sx, kind: 'lip' });
        }
        (self.shipRoot.parent ?? self.shipRoot).add(grp);
        sf.__wl2 = { grp, lip, geos };
      }
      const w2 = sf.__wl2; const H = (x: number, z: number) => sea().heightAt(SHIP.x + x, SHIP.z + z, t);
      w2.grp.visible = true;
      w2.grp.position.set(SHIP.x, 0, SHIP.z);
      for (const { g, sx, kind } of w2.geos) {
        const pa = g.getAttribute('position') as THREE.BufferAttribute;
        if (kind === 'lip') {
          for (let j = 0; j <= NZ; j++) {
            const z = -ZH + (2 * ZH * j) / NZ, x = sx * (hw(z) + 0.07), h = H(x, z);
            pa.setXYZ(j * 2, x, h - 0.12, z); pa.setXYZ(j * 2 + 1, x, h + 1.6, z);
          }
        }
        pa.needsUpdate = true;
      }
      { // the hull's mirror image in the water (analytic, in the ocean shader)
        const u = sea().mat.uniforms;
        u.uHullOn.value = 1;
        (u.uHullA.value as THREE.Vector4).set(SHIP.x, SHIP.z, 18, 2.7);
        (u.uHullB.value as THREE.Vector4).set(self.shipRoot.position.y, 3.1, 7.0, 0);
      }
      const hz = self.kit.env.horizonColour();
      for (const m of w2.lip) m.color.copy(hz).lerp(new THREE.Color('#fff2e0'), 0.45);
    }
    { // the hull is cut at the water surface (a clipping plane), so nothing of the keel shows through or under the swell
      const sf = self as unknown as { __wl?: THREE.Plane };
      const pl = (sf.__wl ??= new THREE.Plane(new THREE.Vector3(0, 1, 0), 0));
      { let lo = 1e9; for (let z = -18; z <= 18.1; z += 3) for (const x of [-2.7, 0, 2.7]) lo = Math.min(lo, sea().heightAt(SHIP.x + x, SHIP.z + z, t)); pl.constant = -(lo - 0.03); } // the hull is cut at the lowest local water line: the swell and the lip cover the rest
      self.core.renderer.localClippingEnabled = true;
      self.shipRoot.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh || self.foam.group.children.includes(o) || o.parent === self.foam.group) return; const mt = m.material as THREE.Material | THREE.Material[]; for (const x of Array.isArray(mt) ? mt : [mt]) if (!x.clippingPlanes) { x.clippingPlanes = [pl]; x.needsUpdate = true; } });
    }
  };
  // camera-frame staging for the icons: x right, y up (metres at depth d), always facing the lens
  const stage = (o: THREE.Object3D, x: number, y: number, d: number, s: number) => {
    const c = cam();
    const fw = c.getWorldDirection(new THREE.Vector3());
    const rt = new THREE.Vector3().crossVectors(fw, c.up).normalize();
    const up = new THREE.Vector3().crossVectors(rt, fw).normalize();
    o.position.copy(c.position).addScaledVector(fw, d).addScaledVector(rt, x).addScaledVector(up, y);
    o.lookAt(c.position);
    o.scale.setScalar(Math.max(0.0001, s));
    o.visible = s > 0.002;
  };
  const hideIcons = () => {
    const p = px();
    for (const o of [p.wreck, p.clap, p.xWreck, p.xClap, ...p.safety, p.count, p.boat]) o.visible = false;
    for (const a of [...p.kids, ...p.adults]) a.hide();
  };

  const shots: Shot[] = [];
  // ---- E1 "The ship just sits there, floating."  (a: close on the dented bow against the berg, sun rays above; b: pull back to the full profile, sun behind)
  const tMid = at('there');
  shots.push({
    a: T.the4, b: tMid, scene: 'payoff', env: 'sunrise', heading: 50,
    rig: (_f, t) => {
      const u = easeInOutSine(R(t, T.the4, tMid));
      return { pos: V(-28 + 4 * u, 2.6 + 0.2 * u, 84 + 4 * u), tgt: V(4, 5, 110), fov: 46 - 2 * u, roll: 0, focus: 34, aperture: 0.35 } as CamState;
    },
    act: (_f, t) => { hideIcons(); ship(t); },
  });
  shots.push({
    a: tMid, b: T.y1500, scene: 'payoff', env: 'sunrise', heading: 84,
    rig: (_f, t) => {
      const u = easeInOutSine(R(t, tMid, T.y1500));
      return { pos: V(-62 + 6 * u, 3.6 + 0.6 * u, 104 - 2 * u), tgt: V(0, 8, 108), fov: 50 - 3 * u, roll: 0, focus: 60, aperture: 0.3 } as CamState;
    },
    act: (_f, t) => { hideIcons(); ship(t); },
  });

  // ---- E2 "1500 people survive."
  const SEATS: [number, number][] = []; // [x across, row]
  for (let r = 0; r < 6; r++) for (const x of [-0.62, 0.0, 0.62]) SEATS.push([x + (r % 2 ? 0.18 : -0.1), r]);
  const cheers = ['cheer', 'wave', 'clap', 'fistPump', 'cheer', 'laugh'] as const;
  const boatPose = (t: number) => {
    const fp = sea().floatPose(BOAT.x, BOAT.z, t * 0.8, 1, 0, 7, 2.6);
    return { y: fp.y * 0.8, pitch: fp.pitch * 0.5, roll: fp.roll * 0.5 };
  };
  const crowdAct = (t: number) => {
    const p = px();
    const bp = boatPose(t);
    p.boat.visible = true;
    p.boat.position.set(BOAT.x, bp.y - 0.12, BOAT.z);
    p.boat.rotation.set(-bp.pitch, Math.PI / 2, -bp.roll, 'YXZ');
    const mood = t > T.survive - 0.2 ? 1 : 0.7;
    const bodies: StumbleActor[] = [...self.crowd, ...p.adults];
    const cam3 = cam();
    for (let i = 0; i < SEATS.length; i++) {
      const [sx, row] = SEATS[i];
      const isKid = i % 5 === 2;
      let a: StumbleActor;
      if (isKid) a = p.kids[Math.min(3, Math.floor(i / 5))];
      else a = bodies[(i - Math.floor(i / 5) - 1 + bodies.length) % bodies.length];
      const w = -2.8 + row * 1.0;
      const y = bp.y + 0.2 + row * 0.16 + (isKid ? 0.08 : 0);
      const u = sx * 1.1 + 0.2 * Math.sin(i * 7.1);
      const sc = isKid ? 0.62 : 1;
      a.place(BOAT.x + w, y, BOAT.z + u, cam3, i % 4 === 1, { yaw: 0 });
      a.mesh.scale.x *= sc;
      a.mesh.scale.y = sc;
      const clip = cheers[(i * 5 + row) % cheers.length];
      const ph = 0.13 * i;
      const pose = perform('lookout', clip, 0, t * mood + ph) as Record<string, unknown>;
      pose.face = 'happy';
      a.draw(pose as never);
    }
    for (const a of bodies) if (!a.mesh.visible) a.hide();
    // the captain, front and centre on the stern thwart, waving
    const fb = self.cast.fabio;
    fb.place(BOAT.x - 3.9, bp.y + 0.18, BOAT.z + 0.4, cam3, false, { yaw: 0.0 });
    fb.mesh.scale.y = 1;
    const pose = perform('fabio', 'wave', T.y1500, t) as Record<string, unknown>;
    pose.face = 'happy';
    fb.draw(pose as never);
  };
  shots.push({
    a: T.y1500, b: T.no, scene: 'payoff', env: 'sunrise', heading: 84,
    rig: (_f, t) => {
      const u = easeInOutSine(R(t, T.y1500, T.no));
      return { pos: V(BOAT.x - 8.2 + 0.9 * u, 2.3, BOAT.z + 0.1), tgt: V(BOAT.x + 1, 2.25 - 0.1 * u, BOAT.z - 0.3), fov: 50 - 3 * u, roll: 0, focus: 8, aperture: 0.5 } as CamState;
    },
    focusAt: V(BOAT.x - 2, 1.8, BOAT.z),
    act: (_f, t) => {
      hideIcons();
      ship(t);
      crowdAct(t);
      const p = px();
      const n = Math.round(1500 * easeInOutCubic(R(t, T.y1500 - 0.02, T.y1500 + 0.4)));
      drawCounter(p, String(n));
      stage(p.count, 0, 1.55, 9.2, pop(t, T.y1500 - 0.02, 0.3, 2.4) * (1 - 0.0 * R(t, T.no - 0.25, T.no)));
    },
  });

  // ---- E3 "No famous wreck at the bottom of the sea, no blockbuster movie"  (two icons, each crossed out with a red toon X)
  const camSea = (t: number, a: number, b: number): CamState => {
    const u = easeInOutSine(R(t, a, b));
    return { pos: V(-58 + 3 * u, 3.4 + 0.2 * u, 100 - 2 * u), tgt: V(2, 10.5, 106), fov: 50 - 3 * u, roll: 0, focus: 9, aperture: 0.3 };
  };
  shots.push({
    a: T.no, b: T.safety, scene: 'payoff', env: 'sunrise', heading: 84,
    rig: (_f, t) => camSea(t, T.no, T.end),
    act: (_f, t) => {
      hideIcons();
      ship(t);
      const p = px();
      const tw = at('wreck'), ts = at('sea'), tb = at('blockbuster'), tm = at('movie');
      const bob = (k: number) => 0.06 * Math.sin(t * 2.0 + k);
      const out = 1 - easeInOutCubic(R(t, T.safety - 0.3, T.safety + 0.1));
      const wsc = pop(t, tw - 0.05, 0.3, 2.0) * out;
      stage(p.wreck, -0.45, 2.7 + bob(0), 9.0, wsc * 1.05);
      p.wreck.rotation.z += 0.04 * Math.sin(t * 1.6);
      const fk = R(t, tw + 0.15, ts + 0.9);
      p.fish.position.set(-0.45 + 1.7 * fk, -0.1 + 0.5 * fk * fk + 0.04 * Math.sin(t * 9), 0.16);
      p.fish.rotation.z = -Math.PI / 2 + 0.5 * fk;
      p.fish.visible = t > tw + 0.15;
      p.fish.scale.setScalar(1.7);
      stage(p.xWreck, -0.45, 2.7 + bob(0), 9.0, pop(t, ts - 0.1, 0.22, 2.6) * out * 1.05);
      p.xWreck.position.addScaledVector(cam().getWorldDirection(new THREE.Vector3()).negate(), 0.25);
      const csc = pop(t, tb - 0.08, 0.3, 2.0) * out;
      stage(p.clap, 0.5, 0.85 + bob(2), 9.0, csc * 1.05);
      // the board snaps shut on "movie"
      p.clapArm.rotation.z = t < tm - 0.1 ? 0.7 : 0.7 * (1 - R(t, tm - 0.1, tm + 0.06)) + 0.12 * Math.max(0, 1 - R(t, tm + 0.06, tm + 0.3)) * Math.sin((t - tm) * 50);
      stage(p.xClap, 0.5, 0.85 + bob(2), 9.0, pop(t, tm + 0.04, 0.22, 2.6) * out * 1.05);
      p.xClap.position.addScaledVector(cam().getWorldDirection(new THREE.Vector3()).negate(), 0.25);
    },
  });

  // ---- E4 "and the safety laws that protect your cruise ship today never even written": safety icons appear, then dissolve away one by one
  const SLOT: [number, number, number][] = [[-0.85, 2.9, 1.0], [0.85, 2.9, 1.0], [0.0, 1.75, 1.15], [-0.85, 0.7, 1.0], [0.85, 0.7, 1.0]];
  const SAY = [at('safety'), at('laws'), at('that'), at('protect'), at('cruise')];
  shots.push({
    a: T.safety, b: T.end + 1, scene: 'payoff', env: 'sunrise', heading: 84,
    rig: (_f, t) => camSea(t, T.safety, T.end),
    act: (_f, t) => {
      hideIcons();
      ship(t);
      const p = px();
      p.safety.forEach((g, i) => {
        const tOut = at('today') + 0.02 + i * 0.17; // dissolve away one by one on "today never even written"
        const k = R(t, tOut, tOut + 0.4);
        const s = pop(t, SAY[i], 0.3, 2.0) * (1 - easeInOutCubic(k));
        const [x, y, sc] = SLOT[i];
        stage(g, x, y + 0.07 * Math.sin(t * 2.1 + i) + 0.6 * k, 9.0, s * sc);
        g.rotation.z += 1.1 * k * (i % 2 ? 1 : -1);
      });
    },
  });
  return shots;
}
