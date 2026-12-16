// PART A of the Titanic short: the bridge beats and the bow POV.
//   A1 "In 1912, the crew spotted the iceberg and slammed the wheel hard to swerve" (night, moonlit bridge, panic, alarm lamp, the wheel spun hard)
//   A2 "What if the captain never turned?"                         (dusk bridge again, the captain's calm stare, the lookout beside him)
//   A3 "What if he ordered full speed"                              (the brass engine-order telegraph slammed to FULL AHEAD, the lookout screams)
//   A4 "straight into the ice?"                                    (bow POV, fast push at the berg, speed streaks, FOV push, bow foam)
// Self-contained: Film passes the closures it owns through `Helpers`. Everything is a pure function of t.
import * as THREE from 'three';
import type { Film, Shot, SceneDef, SceneLight } from '../film_scratch';
import type { StumbleActor } from '../../../engine/stumble';
import { perform } from '../../../engine/kit/chars';
import { CamState, LENS, push, stumbleSubject } from '../../../engine/kit/camera';
import { V } from '../../../engine/kit/interiors';
import { paintBackdrop } from '../../../engine/kit/interiors';
import { MOODS, Mood } from '../../../engine/kit/interiors';
import { WHEEL } from '../../../engine/kit/interiors_sets';
import { easeInOutCubic, remap } from '../../../engine/util';
import { at, T } from '../../titanic/times';

const REW = 0.9; // the VHS rewind (PART B owns it): the bridge comes back at T.now + REW
const PXM = 900 / 1.8; // canvas px per metre of the 1.8 m characters
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const easeOutBack = (x: number, s = 1.7) => { const k = clamp01(x) - 1; return 1 + (s + 1) * k * k * k + s * k * k; };
const easeOutCubic = (x: number) => 1 - Math.pow(1 - clamp01(x), 3);

/** the closures buildShots owns that this part needs */
export interface Helpers {
  OFF: Record<string, THREE.Vector3>;
  RM: (x: number, y: number, z: number) => THREE.Vector3;
  placeFabio: (t: number, o: { face: string; mouth?: string; yaw?: number; target?: readonly number[] | 'cam' }) => void;
  fabioAt: THREE.Vector3;
  ICE: THREE.Vector3;
  headOf: (p: THREE.Vector3, h: number) => readonly [number, number, number];
  gazeAt: (who: THREE.Vector3, h: number, target: readonly number[] | 'cam', mirror?: boolean) => { turn: number; look: number; lookY: number; tilt: number };
  apply: (pose: Record<string, unknown>, g: { turn: number; look: number; lookY: number; tilt: number }) => void;
  shipSet: (t: number) => void;
}

/** per-shot options this part reads in its scene wrappers (via film.curShot.pa) */
interface PA {
  night?: boolean;
  slide?: (t: number) => number; // how far the painted sea slides past the windows (texture u offset)
  alarm?: boolean;
  lever?: (t: number) => number; // telegraph lever angle (rad, 0 = STOP up, 2.25 = FULL)
  streaks?: (t: number) => number; // bow POV speed-streak strength 0..1
}
const paOf = (f: Film) => (f.curShot as (Shot & { pa?: PA }) | null)?.pa;

// the moonlit wheelhouse: cool violet hemisphere, a blue-white key through the windows, warm lamps still burning
const MOON: Mood = {
  name: 'moon', hemiSky: '#4a62b8', hemiGround: '#241f4c', hemi: 0.85, keyColor: '#a9c0ff', key: 2.6, keyDir: V(0.28, 0.5, -1).normalize(),
  fog: '#10163a', fogD: 0.01, clear: '#0c1236', ink: 0.85, bloom: 0.3, bloomThr: 1.05,
  grade: { exposure: 1.0, sat: 0.82, contrast: 1.12, lift: 0.035, warm: -0.02, liftTint: [0.96, 0.98, 1.06] }, tint: [0.92, 0.96, 1.02],
};

/** the night sea behind the wheelhouse windows, with the berg looming in the middle */
function nightBackdrop() {
  const W = 2048, H = 1024, hy = H * 0.7;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  { // my own moonlit sea + sky (the stock night backdrop is paler than the film's night look)
    const sky = g.createLinearGradient(0, 0, 0, hy);
    sky.addColorStop(0, '#060b26'); sky.addColorStop(0.55, '#16245e'); sky.addColorStop(1, '#3a52a0');
    g.fillStyle = sky; g.fillRect(0, 0, W, hy + 2);
    for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(255,255,255,${0.25 + 0.6 * Math.abs(Math.sin(i * 12.9))})`; const r = i % 19 === 0 ? 2.6 : 1.3; g.fillRect(Math.abs(Math.sin(i * 78.2) * W), Math.abs(Math.sin(i * 37.7)) * hy * 0.85, r, r); }
    const mx = W * 0.72, my = hy - H * 0.42;
    const mg = g.createRadialGradient(mx, my, 0, mx, my, 300);
    mg.addColorStop(0, 'rgba(225,235,255,0.85)'); mg.addColorStop(0.25, 'rgba(140,170,240,0.35)'); mg.addColorStop(1, 'rgba(120,150,230,0)');
    g.fillStyle = mg; g.fillRect(mx - 300, my - 300, 600, 600);
    g.fillStyle = '#f4f7ff'; g.beginPath(); g.arc(mx, my, 34, 0, 6.283); g.fill();
    const sea = g.createLinearGradient(0, hy, 0, H);
    sea.addColorStop(0, '#2a3f86'); sea.addColorStop(0.35, '#12205c'); sea.addColorStop(1, '#050a26');
    g.fillStyle = sea; g.fillRect(0, hy, W, H - hy);
    for (let i = 0; i < 700; i++) { // moon glitter on the swell
      const t = Math.pow(Math.abs(Math.sin(i * 3.3)), 1.3), y = hy + 4 + t * (H - hy), sp = 20 + t * 240;
      g.fillStyle = `rgba(210,225,255,${0.25 + 0.45 * Math.abs(Math.sin(i * 9.1))})`;
      g.fillRect(mx + Math.sin(i * 5.7) * sp, y, 8 + 70 * Math.abs(Math.sin(i * 2.9)) * t + 6, 1.5 + t * 3.5);
    }
  }
  const cx = 1010;
  const K = 0.8; // scale about the berg's foot
  const poly = (pts: [number, number][], fill: string) => {
    const q = pts.map(([x, y]) => [cx + (x - cx) * K, b + (y - b) * K] as [number, number]);
    g.beginPath(); g.moveTo(q[0][0], q[0][1]);
    for (const p of q.slice(1)) g.lineTo(p[0], p[1]);
    g.closePath(); g.fillStyle = fill; g.fill();
    g.lineWidth = 5; g.strokeStyle = '#0b1230'; g.lineJoin = 'round'; g.stroke();
  };
  const b = hy + 14;
  // lit left faces, shadowed right faces, snow caps: a faceted crystal mountain
  poly([[cx - 250, b], [cx - 190, hy - 70], [cx - 110, hy - 150], [cx - 40, hy - 250], [cx + 10, hy - 90], [cx - 20, b]], '#cfe3ff');
  poly([[cx - 40, hy - 250], [cx + 70, hy - 170], [cx + 130, hy - 210], [cx + 190, hy - 120], [cx + 250, hy - 70], [cx + 270, b], [cx - 20, b], [cx + 10, hy - 90]], '#7690d0');
  poly([[cx - 110, hy - 150], [cx - 40, hy - 250], [cx + 10, hy - 90], [cx - 60, hy - 60]], '#f2f8ff');
  poly([[cx + 70, hy - 170], [cx + 130, hy - 210], [cx + 190, hy - 120], [cx + 120, hy - 100]], '#a9c0f2');
  poly([[cx - 190, hy - 70], [cx - 110, hy - 150], [cx - 60, hy - 60], [cx - 130, b - 40]], '#a9c8f5');
  // the cold glow at its foot
  const gr = g.createRadialGradient(cx, b, 10, cx, b, 420);
  gr.addColorStop(0, 'rgba(160,200,255,0.45)'); gr.addColorStop(1, 'rgba(160,200,255,0)');
  g.fillStyle = gr; g.globalCompositeOperation = 'lighter'; g.fillRect(cx - 420, b - 420, 840, 440); g.globalCompositeOperation = 'source-over';
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

const night = { tex: null as THREE.Texture | null };

/** called once from the Film constructor: wraps the shared bridge + ext scene defs with this part's night look, alarm lamp, telegraph lever and speed streaks */
export function registerPartA(film: Film): void {
  const room = film.set.room;
  const bridge = film.scenes.bridge!;
  const ext = film.scenes.ext!;
  // ---- the painted backdrops: remember the dusk map, swap in the night one in the A1 shots
  const planes: { m: THREE.MeshBasicMaterial; day: THREE.Texture | null }[] = [];
  room.group.traverse((o) => {
    const me = o as THREE.Mesh;
    if (me.isMesh && me.userData.backdrop) { const m = me.material as THREE.MeshBasicMaterial; planes.push({ m, day: m.map }); }
  });
  night.tex = nightBackdrop();
  const motePts: THREE.Object3D[] = [];
  room.group.traverse((o) => { if ((o as THREE.Points).isPoints) motePts.push(o); });
  // ---- the light shafts (dusk gold -> moon blue)
  const shafts: { u: Record<string, { value: any }>; col: THREE.Color; i: number; mesh: THREE.Object3D }[] = [];
  room.group.traverse((o) => {
    const mt = (o as THREE.Mesh).material as THREE.ShaderMaterial | undefined;
    if (mt && mt.isShaderMaterial && mt.uniforms?.uSeed && mt.uniforms.uColor) shafts.push({ u: mt.uniforms, col: mt.uniforms.uColor.value.clone(), i: mt.uniforms.uI.value, mesh: o });
  });
  // ---- the alarm: a red beacon above the back wall + its point light (intensity 0 outside A1: the light count never changes)
  const beaconMat = new THREE.MeshBasicMaterial({ color: '#ff2a1a' });
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.17, 18, 12), beaconMat);
  beacon.position.set(-1.9, 2.72, -3.55);
  const cage = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.08, 16), new THREE.MeshStandardMaterial({ color: '#3a3a40', metalness: 0.6, roughness: 0.4 }));
  cage.position.set(-1.9, 2.55, -3.55);
  const alarmL = new THREE.PointLight('#ff3322', 0, 9, 2);
  alarmL.position.set(-1.9, 2.6, -3.1);
  const alarmGlow = new THREE.PointLight('#ff3322', 0, 6, 2);
  alarmGlow.position.set(1.5, 2.2, 0.5);
  room.group.add(beacon, cage, alarmL, alarmGlow);
  beacon.visible = false; cage.visible = false;

  const setNight = (on: boolean, slide: number) => {
    for (const p of planes) {
      const tx = on ? night.tex! : p.day;
      if (p.m.map !== tx) { p.m.map = tx; p.m.needsUpdate = true; }
      if (on && p.m.map) p.m.map.offset.x = slide;
      p.m.color.setScalar(on ? 0.27 : 1.05);
    }
    for (const s of shafts) {
      if (on) s.u.uColor.value.set('#5f7fe0'); else s.u.uColor.value.copy(s.col);
      s.u.uI.value = on ? s.i * 0.3 : s.i;
    }
  };

  // ---- the wheel: "slammed the wheel hard" (wheelAngle is shared by the sprite hands and the 3D wheel)
  const a1w = T.y1912 - 0.1;
  const origWheel = film.wheelAngle.bind(film);
  const spin = (t: number) => {
    const u = (t - T.slammed) / 0.5;
    if (t < T.spotted) return 0.05 * Math.sin(t * 1.7);
    if (t < T.slammed) return 0.05 * Math.sin(t * 24) * clamp01((t - T.spotted) * 3); // white-knuckled tremble while he waits for the word
    return -2.0 * easeOutBack(u, 1.35) - 0.35 * clamp01((t - T.slammed - 0.5) / 1.4) + 0.035 * Math.sin(t * 38) * clamp01(u);
  };
  film.wheelAngle = (t: number) => (t >= a1w && t < T.the1 + 0.2 ? spin(t) : origWheel(t));

  // ---- the bridge scene: night grade, alarm beacon pulse, telegraph lever
  film.scenes.bridge = {
    ...bridge,
    update: (t, cam, cs) => {
      const pa = paOf(film);
      setNight(!!pa?.night, pa?.slide ? pa.slide(t) : 0);
      bridge.update(t, cam, cs);
      for (const m of motePts) m.visible = !pa; // the dust motes draw as black specks in this part's close shots
      const al = !!pa?.alarm && t >= T.spotted;
      const pulse = al ? 0.5 + 0.5 * Math.sin((t - T.spotted) * Math.PI * 2 * 2.4) : 0;
      beacon.visible = cage.visible = !!pa?.alarm;
      beaconMat.color.setRGB(0.35 + 0.65 * pulse, 0.02 + 0.1 * pulse, 0.02 + 0.06 * pulse);
      alarmL.intensity = al ? 6 + 30 * pulse : 0;
      alarmGlow.intensity = al ? 2 + 8 * pulse : 0;
      if (pa?.night) {
        film.rig.apply(MOON, room.center().add(room.group.position), room.shadowSize(), 0.9);
      }
      if (pa?.lever) {
        const lv = film.fgProps[0]?.userData.lever as THREE.Object3D | undefined;
        if (lv) lv.rotation.z = -pa.lever(t);
      }
    },
    light: (shot, t, cam, cs) => {
      const pa = (shot as Shot & { pa?: PA }).pa;
      const base = bridge.light(shot, t, cam, cs);
      if (!pa?.night) return base;
      const al = pa.alarm && t >= T.spotted ? 0.5 + 0.5 * Math.sin((t - T.spotted) * Math.PI * 2 * 2.4) : 0;
      const L: SceneLight = {
        clear: new THREE.Color(MOON.clear), grade: MOON.grade, ink: MOON.ink, bloom: 0.12, bloomThr: 1.35,
        tint: [MOON.tint[0] + 0.5 * al, MOON.tint[1] - 0.06 * al, MOON.tint[2] - 0.12 * al], tintStrength: 0.35,
        post: { haze: { on: false, color: [0.5, 0.5, 0.6], density: 0, horizon: 0, sun: 0, noise: 0 }, rays: { on: false, strength: 0 }, ca: { strength: 0 } }, // the painted backdrop has no depth: any haze density washes it out
      };
      return L;
    },
  } satisfies SceneDef;

  // ---- the ext scene: speed streaks for the bow POV (screen-space radial lines parked in front of the lens)
  const streakGroup = new THREE.Group();
  const SN = 44;
  const mats = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.55, depthTest: false, depthWrite: false, fog: false, side: THREE.DoubleSide });
  const streaks: THREE.Mesh[] = [];
  for (let i = 0; i < SN; i++) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mats);
    m.layers.set(1); m.renderOrder = 998; m.frustumCulled = false;
    streakGroup.add(m); streaks.push(m);
  }
  streakGroup.visible = false;
  film.scene.add(streakGroup);
  const rnd = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  film.scenes.ext = {
    ...ext,
    update: (t, cam, cs) => {
      ext.update(t, cam, cs);
      const pa = paOf(film);
      const k = pa?.streaks ? pa.streaks(t) : 0;
      streakGroup.visible = k > 0.01;
      if (k <= 0.01) return;
      const fw = cam.getWorldDirection(new THREE.Vector3());
      const D = 6;
      const half = Math.tan((cam.fov * Math.PI) / 360) * D;
      const q = new THREE.Quaternion(), qz = new THREE.Quaternion();
      const zAxis = new THREE.Vector3(0, 0, 1);
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion), up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
      streaks.forEach((m, i) => {
        const th = rnd(i) * Math.PI * 2;
        const ph = (t * (1.7 + 1.6 * rnd(i + 50)) + rnd(i + 90)) % 1; // 0..1: radius runs outward
        const rho = half * (0.28 + 1.55 * ph * ph);
        const len = half * (0.12 + 0.55 * k) * (0.5 + ph);
        const wid = half * 0.007 * (0.6 + rnd(i + 20));
        const p = cam.position.clone().addScaledVector(fw, D).addScaledVector(right, Math.cos(th) * rho * 0.62).addScaledVector(up, Math.sin(th) * rho);
        m.position.copy(p);
        qz.setFromAxisAngle(zAxis, Math.atan2(Math.sin(th), Math.cos(th) * 0.62));
        q.copy(cam.quaternion).multiply(qz);
        m.quaternion.copy(q);
        m.scale.set(len, wid, 1);
        m.visible = ph > 0.08 && rnd(i + 5) < 0.4 + 0.6 * k;
      });
      mats.opacity = 0.5 * k;
    },
  } satisfies SceneDef;
}

/** the part's shots (time order) */
export function partShotsA(film: Film, h: Helpers): Shot[] {
  const { OFF, RM, ICE, fabioAt } = h;
  const shots: Shot[] = [];
  const cam = () => film.core.camera;
  const feetW = (p: THREE.Vector3) => p.clone().add(OFF.bridge);
  const bridgeHead = (p: THREE.Vector3, hgt = 1.7) => h.headOf(p, hgt);
  const iceT = [ICE.x, ICE.y, ICE.z] as const;

  /** one actor on the bridge floor: clip + hand-written tweaks + gaze */
  const act = (a: StumbleActor, who: string, clip: Parameters<typeof perform>[1], t0: number, t: number, p: THREE.Vector3, o: { flip?: boolean; yaw?: number; target?: readonly number[] | 'cam'; hgt?: number; mod?: (pose: Record<string, any>) => void } = {}) => {
    const w = feetW(p);
    a.place(w.x, w.y, w.z, cam(), o.flip ?? false, { yaw: o.yaw ?? 0 });
    const pose = perform(who, clip, t0, t) as Record<string, any>;
    o.mod?.(pose);
    if (o.target) h.apply(pose, h.gazeAt(p, o.hgt ?? 1.7, o.target, o.flip ?? false));
    a.draw(pose as never);
  };
  /** camera-right components (x,z) normalised, and the px offset of a world point from a feet position along the sprite's plane */
  const pxOf = (feet: THREE.Vector3, wp: THREE.Vector3): [number, number] => {
    const fw = cam().getWorldDirection(new THREE.Vector3());
    const rx = -fw.z, rz = fw.x, rl = Math.hypot(rx, rz) || 1;
    return [(((wp.x - feet.x) * rx + (wp.z - feet.z) * rz) / rl) * PXM, -wp.y * PXM];
  };
  /** the helmsman: both hands on the real rim (same maths as the captain's), a second set of hands drawn with the body */
  const helm = (t: number, o: { face: string; mouth?: string; target: readonly number[]; side?: number; talk?: number }) => {
    const a = film.crowd[2]; // the sailor
    const feet = V(WHEEL.x - 0.42 * (o.side ?? 1), 0, WHEEL.z - 0.14);
    const w = feetW(feet);
    a.place(w.x, w.y, w.z, cam(), (o.side ?? 1) < 0, { yaw: 0.4 * (o.side ?? 1) });
    const r = film.wheelAngle(t);
    const pose = perform('crew', 'steer', 0, t) as Record<string, any>;
    delete pose.item;
    const R = WHEEL.R * PXM, cy = WHEEL.cy * PXM;
    const axis = pxOf(feet, V(WHEEL.x, 0, WHEEL.z))[0];
    const th = 1.18, hr = R * 0.97;
    const mir = (o.side ?? 1) < 0 ? -1 : 1;
    pose.handL = [axis * mir + hr * Math.sin(-th - r), -(cy + hr * Math.cos(-th - r) + 2)];
    pose.handR = [axis * mir + hr * Math.sin(th - r), -(cy + hr * Math.cos(th - r) + 2)];
    pose.holdL = 'wheel'; pose.holdR = 'wheel'; pose.stretch = 1;
    pose.face = o.face; if (o.mouth) pose.mouth = o.mouth;
    if (o.talk !== undefined) pose.talk = o.talk;
    h.apply(pose, h.gazeAt(feet, 1.8, o.target));
    a.draw(pose as never);
  };
  const shake = (t: number, t0: number, amp: number, dur = 1.2) => {
    const e = Math.exp(-Math.max(0, t - t0) / (dur * 0.4)) * (t >= t0 ? 1 : 0);
    return V(Math.sin(t * 61) * amp * e, Math.sin(t * 47 + 1) * amp * e * 0.7, Math.sin(t * 53 + 2) * amp * e * 0.4);
  };
  const dolly = (a: { pos: [number, number, number]; tgt: [number, number, number]; fov: number }, b: { pos: [number, number, number]; tgt: [number, number, number]; fov: number }, t0: number, t1: number, dof: number, extra?: (t: number) => { sh?: THREE.Vector3; roll?: number }) => (_f: Film, t: number): CamState => {
    const e = easeInOutCubic(clamp01((t - t0) / (t1 - t0)));
    const l = (i: number, k: 'pos' | 'tgt') => a[k][i] + (b[k][i] - a[k][i]) * e;
    const x = extra?.(t);
    const sh = x?.sh ?? V(0, 0, 0);
    return { pos: RM(l(0, 'pos'), l(1, 'pos'), l(2, 'pos')).add(sh), tgt: RM(l(0, 'tgt'), l(1, 'tgt'), l(2, 'tgt')), fov: a.fov + (b.fov - a.fov) * e, roll: x?.roll ?? 0, focus: 4, aperture: dof / 10 };
  };
  const showFg = (tele: { x: number; z: number; yaw: number; sc: number } | null, railOnly = false) => {
    for (const o of film.fgProps) o.visible = !!tele;
    if (!tele) return;
    if (railOnly) { film.fgProps[0].visible = false; return; }
    film.fgProps[0].position.set(tele.x, 0, tele.z);
    film.fgProps[0].rotation.y = tele.yaw;
    film.fgProps[0].scale.setScalar(tele.sc);
  };
  const wob = (t: number) => at('In');
  void wob;

  const lookoutP = V(-1.0, 0, -0.95); // the lookout stands at the window, left
  const officerP = V(1.7, 0, -0.9);
  const capHead = () => h.headOf(fabioAt, 1.8);

  // =================================================================================================== A1: night bridge, the real timeline
  const A1 = (extra: Partial<PA> = {}): PA => ({ night: true, alarm: true, slide: (t) => 0.012 * easeInOutCubic(remap(t, T.slammed, T.the1)) + 0.0 * t, ...extra });
  const a1 = T.y1912 - 0.1;
  // A1a "In 1912, the crew": a quiet moonlit bridge, the lookout scanning with binoculars, the captain's calm stare (the calm before)
  shots.push(Object.assign({
    a: a1, b: T.spotted, scene: 'bridge' as const,
    rig: dolly({ pos: [0.5, 1.0, 4.8], tgt: [-0.15, 1.15, -1.6], fov: 44 }, { pos: [0.35, 1.0, 4.0], tgt: [-0.15, 1.15, -1.6], fov: 41 }, a1, T.spotted, 14),
    focusAt: RM(-0.3, 1.0, -1.4),
    act: (f: Film, t: number) => {
      showFg({ x: -0.95, z: 2.4, yaw: 0.5, sc: 0.62 }, true);
      h.placeFabio(t, { face: 'cold', mouth: 'flat', yaw: -0.42, target: iceT });
      helm(t, { face: 'pill', target: iceT });
      act(f.cast.lookout, 'lookout', 'binoculars', a1, t, lookoutP, { yaw: 0.35 });
    },
  }, { pa: { night: true, alarm: false, slide: () => 0 } as PA }));
  // A1b "spotted the iceberg and": the lookout, close: shouting, pointing hard; the alarm starts to pulse
  shots.push(Object.assign({
    a: T.spotted, b: T.slammed, scene: 'bridge' as const,
    rig: dolly({ pos: [0.2, 1.15, 2.2], tgt: [-1.0, 1.35, -0.85], fov: 40 }, { pos: [-0.15, 1.2, 1.6], tgt: [-1.0, 1.4, -0.85], fov: 34 }, T.spotted, T.slammed, 13, (t) => ({ sh: shake(t, T.spotted, 0.03, 0.8), roll: 0.03 * Math.sin(t * 9) })),
    focusAt: RM(lookoutP.x, 1.5, lookoutP.z),
    act: (f: Film, t: number) => {
      showFg(null);
      const sp = remap(t, T.spotted, T.spotted + 0.2);
      act(f.cast.lookout, 'lookout', 'point', T.spotted, t, lookoutP, {
        yaw: 0.28, target: iceT,
        mod: (p) => {
          p.face = 'yell'; p.talk = 0.5 + 0.5 * Math.sin(t * 22); p.sweat = (t * 1.1) % 1; p.eyeScale = 1.2;
          p.armR = [1.55 + 0.6 * sp, 0.05]; p.armL = [1.9 + 0.3 * Math.sin(t * 17), 0.3]; p.gestR = 'point'; p.dy = -8 * Math.abs(Math.sin(t * 13));
        },
      });
      act(f.crowd[6], 'boss', 'shock', T.spotted + 0.1, t, officerP, { yaw: -0.3, target: iceT, mod: (p) => { p.face = 'shock'; p.sweat = (t * 0.8 + 0.4) % 1; } });
      h.placeFabio(t, { face: 'panic', mouth: 'teeth', yaw: -0.42, target: iceT });
      helm(t, { face: 'panic', target: iceT, side: 1 });
    },
  }, { pa: A1() }));
  // A1c "and slammed the wheel hard to": both of them heave the wheel over; the camera shoves in and shakes
  shots.push(Object.assign({
    a: T.slammed, b: T.swerve, scene: 'bridge' as const,
    rig: dolly({ pos: [0.25, 0.95, 3.1], tgt: [0.0, 1.05, -1.9], fov: 46 }, { pos: [0.1, 0.9, 2.2], tgt: [0.0, 1.0, -1.9], fov: 38 }, T.slammed, T.swerve, 12, (t) => ({ sh: shake(t, T.slammed, 0.07, 1.0), roll: -0.05 * clamp01((t - T.slammed) / 0.5) })),
    focusAt: RM(0.1, 1.05, -1.9),
    act: (f: Film, t: number) => {
      showFg(null);
      const hold = t - T.slammed;
      h.placeFabio(t, { face: hold < 0.4 ? 'yell' : 'angry', mouth: 'teeth', yaw: -0.42, target: [WHEEL.x + OFF.bridge.x, WHEEL.cy, WHEEL.z + 0.2] });
      helm(t, { face: 'yell', target: [WHEEL.x + OFF.bridge.x, WHEEL.cy, WHEEL.z + 0.2], talk: 0.5 + 0.5 * Math.sin(t * 20) });
    },
  }, { pa: A1() }));
  // A1d "swerve": the whole bridge leans, the berg slides past the windows
  shots.push(Object.assign({
    a: T.swerve, b: T.the1, scene: 'bridge' as const,
    rig: dolly({ pos: [-0.2, 1.25, 4.9], tgt: [0.3, 1.3, -1.8], fov: 50 }, { pos: [0.3, 1.2, 4.6], tgt: [0.3, 1.3, -1.8], fov: 47 }, T.swerve, T.the1, 12, (t) => ({ sh: shake(t, T.swerve, 0.04, 0.9), roll: -0.1 - 0.03 * Math.sin(t * 7) })),
    focusAt: RM(0.1, 1.2, -1.8),
    act: (f: Film, t: number) => {
      showFg({ x: 0.7, z: 2.3, yaw: -0.5, sc: 0.62 });
      h.placeFabio(t, { face: 'angry', mouth: 'teeth', yaw: -0.42, target: iceT });
      helm(t, { face: 'yell', target: iceT });
      act(f.cast.lookout, 'lookout', 'stagger', T.swerve, t, V(-1.1, 0, -0.5), { yaw: 0.3, target: iceT, mod: (p) => { p.face = 'panic'; } });
      act(f.crowd[6], 'boss', 'cower', T.swerve, t, V(1.9, 0, -0.7), { yaw: -0.3 });
    },
  }, { pa: A1({ slide: (t) => 0.02 + 0.06 * easeInOutCubic(remap(t, T.swerve, T.the1 + 0.3)) }) }));

  // =================================================================================================== A2: "What if the captain never turned?" (dusk bridge)
  const a2 = T.now + REW;
  const capWord = at('captain');
  // A2a "What if the": the two-shot again, golden hour, the lookout beside him fidgeting at the captain
  shots.push({
    a: a2, b: capWord, scene: 'bridge',
    rig: dolly({ pos: [0.3, 0.9, 4.6], tgt: [-0.25, 1.1, -1.5], fov: 42 }, { pos: [0.25, 0.95, 3.7], tgt: [-0.25, 1.1, -1.5], fov: 39 }, a2, capWord, 14),
    focusAt: RM(0.1, 1.0, -1.7),
    act: (f, t) => {
      showFg({ x: 0.5, z: 1.9, yaw: -0.4, sc: 0.55 });
      h.placeFabio(t, { face: 'cold', mouth: 'flat', yaw: -0.42, target: iceT });
      act(f.cast.lookout, 'lookout', 'nervous', a2, t, V(-0.62, 0, -1.25), { yaw: 0.4, target: capHead(), mod: (p) => { p.face = 'worried'; } });
    },
  });
  // A2b "captain never turned?": push on the captain: the deadpan stare out of the window, the lookout looking up at him from the frame's edge
  const sub = stumbleSubject(fabioAt.clone().add(OFF.bridge), 1.8, 0);
  const rA2b = push(sub, 'MS', { dur: T.what2 - capWord, pct: 16, angle: 'eye', fov: LENS.normal, dof: 6, seed: 21, az: 14 });
  shots.push({
    a: capWord, b: T.what2, scene: 'bridge',
    rig: (_f, t) => rA2b(Math.max(0, t - capWord)),
    focusAt: fabioAt.clone().add(OFF.bridge).add(V(0, 1.2, 0)),
    act: (f, t) => {
      showFg(null);
      h.placeFabio(t, { face: 'cold', mouth: 'flat', yaw: -0.3, target: iceT });
      act(f.cast.lookout, 'lookout', 'nervous', a2, t, V(-0.42, 0, -1.55), { yaw: 0.35, target: capHead(), mod: (p) => { p.face = 'worried'; p.sweat = (t * 0.7) % 1; } });
    },
  });

  // =================================================================================================== A3: "What if he ordered full speed": the telegraph slammed to FULL AHEAD
  const TEL = { x: 1.05, z: -1.7, yaw: -0.28, sc: 0.78 };
  const dialC = () => V(TEL.x, 1.28 * TEL.sc, TEL.z + 0.09 * TEL.sc);
  /** world position of the lever's grip for lever angle a (the item faces +z, yaw about Y) */
  const leverTip = (a: number) => {
    const L = 0.4 * TEL.sc;
    const loc = V(Math.sin(a) * L, Math.cos(a) * L, 0); // rotation.z = -a : (0,L) -> (L sin a, L cos a)
    loc.applyAxisAngle(V(0, 1, 0), TEL.yaw);
    return dialC().add(loc);
  };
  const full = at('full'), speed = at('speed');
  const lever = (t: number) => 2.25 * easeOutBack(remap(t, full - 0.05, speed + 0.02), 1.6);
  const capAtTele = V(0.36, 0, -1.72);
  const captainSlam = (f: Film, t: number, face: string, reach: number) => {
    const a = f.cast.fabio;
    const w = feetW(capAtTele);
    a.place(w.x, w.y, w.z, cam(), false, { yaw: -0.25, squash: t > speed && t < speed + 0.14 ? 0.2 : 0 });
    const pose = perform('fabio', 'idle', 0, t) as Record<string, any>;
    const tip = leverTip(lever(t)).add(OFF.bridge);
    const [hx, hy] = pxOf(w, tip);
    pose.handR = [hx * reach + (1 - reach) * 130, hy * reach + (1 - reach) * -300];
    pose.holdR = undefined; pose.stretch = 1; pose.elbowR = 1;
    pose.armL = [0.3, 0.1];
    pose.face = face; pose.mouth = face === 'angry' ? 'teeth' : 'flat';
    pose.lean = 0;
    pose.tilt = 0.06 * clamp01((t - full) / 0.4);
    if (t > speed) pose.headDy = 14 * Math.exp(-(t - speed) * 7);
    h.apply(pose, h.gazeAt(capAtTele, 1.8, t < full ? iceT : [tip.x, tip.y, tip.z]));
    a.draw(pose as never);
  };
  const scream = (f: Film, t: number) => act(f.cast.lookout, 'lookout', 'panic', T.what2, t, V(1.55, 0, -2.45), {
    yaw: -0.3, target: h.headOf(capAtTele, 1.8), mod: (p) => {
      const k = clamp01((t - full) / 0.3);
      p.face = k > 0.1 ? 'yell' : 'panic'; p.talk = k * (0.5 + 0.5 * Math.sin(t * 24)); p.armL = [2.5 + 0.1 * Math.sin(t * 15), 0.3]; p.armR = [2.5 - 0.1 * Math.sin(t * 15), 0.3];
    },
  });
  // A3a "What if he ordered": he steps up to the telegraph, hand rising, the lookout watching in dread
  shots.push({
    a: T.what2, b: full, scene: 'bridge',
    rig: dolly({ pos: [0.95, 1.0, 3.6], tgt: [0.8, 1.1, -1.7], fov: 42 }, { pos: [0.9, 1.0, 3.1], tgt: [0.8, 1.1, -1.7], fov: 39 }, T.what2, full, 13),
    focusAt: RM(0.4, 1.2, -1.7),
    act: (f, t) => {
      showFg(TEL);
      captainSlam(f, t, 'cold', 0.25 + 0.75 * easeInOutCubic(remap(t, T.what2, full)));
      act(f.cast.lookout, 'lookout', 'nervous', T.what2, t, V(1.55, 0, -2.45), { yaw: -0.3, target: h.headOf(capAtTele, 1.8), mod: (p) => { p.face = 'worried'; p.sweat = (t * 0.9) % 1; } });
    },
  });
  // A3b "full speed": the lever slams to FULL AHEAD with a clunk (shake on "speed"), the lookout screaming
  shots.push({
    a: full, b: T.straight2, scene: 'bridge',
    rig: dolly({ pos: [0.35, 1.05, 3.0], tgt: [0.7, 1.1, -1.7], fov: 40 }, { pos: [0.5, 1.02, 2.3], tgt: [0.75, 1.1, -1.7], fov: 36 }, full, T.straight2, 14, (t) => ({ sh: shake(t, speed, 0.08, 0.7) })),
    focusAt: V(TEL.x + OFF.bridge.x, 1.0, TEL.z + OFF.bridge.z),
    act: (f, t) => {
      showFg(TEL);
      captainSlam(f, t, t < speed ? 'cold' : 'angry', 1);
      scream(f, t);
    },
  });
  for (const s of shots.slice(-2)) (s as Shot & { pa?: PA }).pa = { lever };

  // =================================================================================================== A4: bow POV "straight into the ice?"
  const here = T.here;
  const zs = (t: number) => { const u = t - T.straight2; return 36 + 24 * u + 11 * u * u; };
  const streakK = (t: number) => clamp01(remap(t, T.straight2, T.straight2 + 0.5)) * 0.7 + 0.3 * clamp01(remap(t, T.straight2 + 0.5, here));
  shots.push(Object.assign({
    a: T.straight2, b: here, scene: 'ext' as const,
    rig: (_f: Film, t: number): CamState => {
      const u = remap(t, T.straight2, here), z = zs(t);
      const sh = shake(t, T.straight2, 0.0, 1);
      void sh;
      return { pos: V(1.8 + 0.05 * Math.sin(t * 29) * (0.3 + u), 7.1 - 0.6 * u + 0.04 * Math.sin(t * 41), z + 11.5), tgt: V(0, -9 + 15 * u, z + 120), fov: 62 + 22 * u * u, roll: 0.02 * Math.sin(t * 23) * (0.3 + u), focus: 40, aperture: 0.25 };
    },
    act: (_f: Film, t: number) => {
      film.berg.group.position.set(0, 0, 140);
      film.shipRoot.position.set(0, 0, zs(t));
      film.shipRoot.rotation.set(0.012 * Math.sin(t * 9), 0, 0.02 * Math.sin(t * 6));
      film.ship.setFold(0);
      film.ship.update(t);
      film.foam.update(t, 1.5 + 0.8 * remap(t, T.straight2, here));
    },
  }, { pa: { streaks: streakK } as PA }));
  return shots;
}
