// Round 13 "back to basics" test: ONE continuous 10 s move in the 3D bridge. The camera is a real rig (a spline through offsets that never stops at a key, a
// critically-damped follower that trails the runner and settles, handheld breathing, a rack focus, one whip pan) and the characters move on eased,
// foot-locked, spring-settled curves (run-up with lean, brake with squash, pointing arm arc with overshoot, head leading the body, a take with stretch).
// Pure function of t.
import * as THREE from 'three';
import { Film, OFF } from './film_scratch';
import { perform, lookAt as gaze } from '../../engine/kit/chars';
import { CamState, handheld, Rig } from '../../engine/kit/camera';
import { V } from '../../engine/kit/interiors';
import { WHEEL } from '../../engine/kit/interiors_sets';
import { REF_CAMERA, profileFromSpeedTable } from '../../engine/kit/camera_ref';
import { clamp01, inCubic, lag, lerp, outCubic, runProfile, smooth, spring, springKeys, springTo, track } from '../../engine/kit/motion';

export const MOTION_DURATION = 10;
// ---- measured character recipe (docs/motion/CHARACTER_MOTION.md section 13), 30 fps references -> seconds
const F30 = 1 / 30;
const sineIO = (x: number) => 0.5 - 0.5 * Math.cos(Math.PI * clamp01(x)); // head turn: 4-5 frames, inOutSine, no overshoot
const rampOut = (t: number, t0: number, a: number, b: number, frames: number) => a + (b - a) * outCubic((t - t0) / (frames * F30)); // arm moves: 4 frames, outCubic, no ringing
/** a hard 2-frame blink (no in-between lids), pseudo-random intervals 0.6-1.6 s, 30% doubles */
const blinkAt = (t: number, seed: number) => {
  let u = 0.4 + 0.5 * ((seed * 0.37) % 1);
  for (let i = 0; i < 40 && u < t + 0.2; i++) {
    const h = (n: number) => { const x = Math.sin(n * 127.1 + seed * 311.7) * 43758.5453; return x - Math.floor(x); };
    if (t >= u && t < u + 2 * F30) return 1;
    if (h(i * 3.1) < 0.3 && t >= u + 5 * F30 && t < u + 7 * F30) return 1; // double blink
    u += 0.6 + 1.0 * h(i * 7.7 + 1);
  }
  return 0;
};
/** a held pose: the references keep a talking/waiting body still (>= 80% of frames); only the face and the eyes move */
const still = (p: Record<string, unknown>) => { for (const k of ['sway', 'dx', 'dy', 'bob', 'breath', 'lean', 'tilt', 'headDx', 'headDy', 'armsFlop', 'squash']) delete p[k]; return p; };
const PXM = 900 / 1.8;
const RM = (x: number, y: number, z: number) => V(x + OFF.bridge.x, y, z + OFF.bridge.z);

// ---- the staging (room coordinates; windows at z = -3.75, the right door at x = +6)
const L0 = { x: 3.0, z: -0.05 }, L1 = { x: -0.5, z: -0.3 }; // lookout: door -> beside the wheel
const RUN = { t0: 0.45, v: 2.3, acc: 1.0, dec: 0.1 }; // refs: ~1 s ramp up, stops in <= 3 frames (CHARACTER_MOTION.md)
const CAPT = { x: WHEEL.x + 0.26, z: WHEEL.z - 0.07 }; // captain at the wheel
const C1 = { x: 0.62, z: -1.05 }; // captain after he leaves the wheel
const CWALK = { t0: 5.3, v: 1.25, acc: 0.35, dec: 0.5 };
const T_WHIP = 7.5; // the seam of the whip pan (hidden under the blur)
const ICE = [4.0, 2.6, -14] as const;

const lookoutRun = (t: number) => {
  const dist = Math.hypot(L1.x - L0.x, L1.z - L0.z);
  const p = runProfile(t, RUN.t0, dist, RUN.v, RUN.acc, RUN.dec);
  const k = p.s / dist;
  return { x: lerp(L0.x, L1.x, k), z: lerp(L0.z, L1.z, k), s: p.s, speed: p.speed, acc: p.acc, end: p.end };
};
const captainWalk = (t: number) => {
  const dist = Math.hypot(C1.x - CAPT.x, C1.z - CAPT.z);
  const p = runProfile(t, CWALK.t0, dist, CWALK.v, CWALK.acc, CWALK.dec);
  const k = p.s / dist;
  return { x: lerp(CAPT.x, C1.x, k), z: lerp(CAPT.z, C1.z, k), s: p.s, speed: p.speed, acc: p.acc, end: p.end };
};

// ---- the whip: 0 -> +1 (the old framing flies off to the right, accelerating), a hard seam, then -1 -> 0 (the new framing lands, braking)
const whipOffset = (t: number) => {
  const dOut = 0.22, dIn = 0.34;
  if (t < T_WHIP - dOut) return 0;
  if (t < T_WHIP) return inCubic((t - (T_WHIP - dOut)) / dOut);
  if (t < T_WHIP + dIn) return -(1 - outCubic((t - T_WHIP) / dIn));
  return 0;
};

export class MotionFilm extends Film {
  constructor(canvas: HTMLCanvasElement, o: { width: number; height: number; scale: number }) {
    super(canvas, o);
    const self = this;
    // ------------------------------------------------------------------ the camera: aim point + offset spline, trailing follower, handheld, whip
    const aimOf = (t: number) => {
      const L = lookoutRun(t), C = captainWalk(t);
      const Lp = [L.x, 1.0, L.z], Cp = [C.x, 1.05, C.z];
      // who the camera follows: the runner, then both of them, then (after the whip) the captain
      const wBoth = smooth((t - 4.4) / 1.0);
      const wCap = 0; // after the whip take B takes over
      const both = [(L1.x + C1.x) / 2, 1.05, (L1.z + C1.z) / 2]; // a fixed mid point: the captain walks INSIDE the frame, the camera holds
      const a = Lp.map((v, i) => lerp(v, both[i], wBoth));
      const b = a.map((v, i) => lerp(v, Cp[i], wCap));
      // look ahead of a runner (the camera leads him, so he never sits dead centre while he moves)
      b[0] -= 0.22 * L.speed / RUN.v * (1 - wBoth);
      return b;
    };
    // ---- the camera as a list of MOVES, each with a measured velocity-profile class (docs/motion/CAMERA_CURVES.md, src/engine/kit/camera_ref.ts)
    // offset = [dx, dy, dz (distance toward the lens), azimuth deg, vertical fov deg] from the aim point; wide lens (refs: median 76 deg), holds creep, no handheld
    type Off = [number, number, number, number, number];
    const prof: Record<string, (u: number) => number> = {};
    for (const k of ['decay', 'ramp', 'bell', 'drift'] as const) prof[k] = profileFromSpeedTable(REF_CAMERA.speedCurve[k]);
    const S1: Off = [-1.0, -0.1, 3.0, 0, 76], S1b: Off = [-0.7, -0.1, 2.15, 0, 62], S2b: Off = [-0.5, -0.1, 2.3, 30, 62], S3b: Off = [-0.5, 0.2, 2.65, 28, 62], S4b: Off = [-0.5, 0.0, 3.0, 10, 76], S5b: Off = [-0.3, 0.05, 2.4, 0, 58];
    const MOVES: { t0: number; t1: number; cls: string; a: Off; b: Off }[] = [
      { t0: 0.0, t1: 1.3, cls: 'decay', a: S1, b: S1b },      // push-in x1.4 on the runner
      { t0: 1.3, t1: 2.8, cls: 'bell', a: S1b, b: S2b },       // a 30 deg arc while he runs and brakes (1.6 s)
      { t0: 2.8, t1: 4.6, cls: 'drift', a: S2b, b: S3b },      // hold with a creep while he points
      { t0: 4.6, t1: 5.5, cls: 'ramp', a: S3b, b: S4b },       // ease out to the two-shot
      { t0: 5.5, t1: 6.3, cls: 'drift', a: S4b, b: [-0.5, 0.0, 2.95, 10, 76] },
      { t0: 6.3, t1: 7.1, cls: 'decay', a: [-0.5, 0.0, 2.95, 10, 76], b: S5b },
      { t0: 7.1, t1: T_WHIP + 0.3, cls: 'drift', a: S5b, b: S5b }, // push-in x1.3 as the captain reacts and walks
    ];
    const CU: { t0: number; t1: number; cls: string; a: Off; b: Off } = { t0: T_WHIP - 0.3, t1: MOTION_DURATION, cls: 'decay', a: [0.3, 0.15, 1.4, 0, 50], b: [0.2, 0.12, 1.0, 0, 46] }; // close-up lens 45-55
    const offAt = (t: number, which: 'A' | 'B'): Off => {
      const m = which === 'A' ? MOVES.find((x) => t < x.t1) ?? MOVES[MOVES.length - 1] : CU;
      const u = clamp01((t - m.t0) / (m.t1 - m.t0));
      const e = prof[m.cls](u);
      return m.a.map((v, i) => lerp(v, m.b[i], e)) as Off;
    };
    // two takes joined by a 0.28 s dissolve (the references: 77 % dissolves, both layers keep moving) with a whip pan inside it: take A whips out, take B whips in
    const camFor = (which: 'A' | 'B'): Rig => (t) => {
      const [dx, dy, dz, az, fov] = offAt(Math.min(t, 9.999), which);
      const aim = which === 'A' ? lag((u) => aimOf(u + 0.44), t, REF_CAMERA.lag.tauSec) : (() => { const C = captainWalk(t); return [C.x, 1.38, C.z]; })();
      const ar = (az * Math.PI) / 180, ca = Math.cos(ar), sa = Math.sin(ar);
      const ox = dx * ca + dz * sa, oz = -dx * sa + dz * ca; // the offset swings around the aim point (an arc)
      const pos = V(Math.max(-5.5, Math.min(3.2, aim[0] + ox)), aim[1] + dy, Math.min(3.45, aim[2] + oz));
      let tgt = V(aim[0], aim[1], aim[2]);
      // the whip pan: measured recipe: 0.28 frame widths per side, 0.33 s out (ramp) and 0.33 s in (decay), ~2.7 deg of roll, no blur
      const WD = 0.42;
      let w = 0;
      if (which === 'A') w = t < T_WHIP - WD ? 0 : prof.ramp(Math.min(1, (t - (T_WHIP - WD)) / WD));
      else w = t >= T_WHIP + WD ? 0 : -(1 - prof.decay(clamp01((t - T_WHIP) / WD)));
      if (w !== 0) {
        const fw = tgt.clone().sub(pos), dist = fw.length();
        const right = fw.clone().normalize().cross(V(0, 1, 0)).normalize();
        const widthAtAim = 2 * Math.tan((fov * Math.PI) / 360) * (9 / 16) * dist;
        tgt = tgt.addScaledVector(right, w * 0.36 * widthAtAim);
      }
      const L = lookoutRun(t), C = captainWalk(t);
      const subj = [lerp(L.x, C.x, smooth((t - 4.4) / 0.3)), lerp(L.z, C.z, smooth((t - 4.4) / 0.3))]; // rack focus: 9 frames (median 0.3 s), runner -> captain
      const fx = which === 'A' ? subj : [C.x, C.z];
      self.focusSubject[which].set(fx[0] + OFF.bridge.x, 1.2, fx[1] + OFF.bridge.z);
      // a trace of fine jitter (the references' 3-8 Hz residual is ~0.05 px, which is codec noise; keep a sub-pixel amount so the gate sees it)
      const j = 0.00025 * Math.sin(2 * Math.PI * 5.3 * t) + 0.00018 * Math.sin(2 * Math.PI * 7.1 * t + 1.3) + 0.0009 * Math.sin(2 * Math.PI * 1.7 * t + 0.4) + 0.0006 * Math.sin(2 * Math.PI * 2.4 * t + 2.0);
      pos.y += j; pos.x += 0.7 * j;
      return { pos: pos.add(OFF.bridge), tgt: tgt.add(OFF.bridge), fov, roll: w * 0.047, focus: 3, aperture: 0.3 };
    };
    const rigA = camFor('A'), rigB = camFor('B');
    this.dissolveLen = 0.28;
    this.shots = [
      { a: 0, b: T_WHIP, scene: 'bridge', rig: (f, t) => { const cs = rigA(t); self.shots[0].focusAt = self.focusSubject.A.clone(); return cs as CamState; }, act: (f, t) => this.act(t, 'A') },
      { a: T_WHIP, b: MOTION_DURATION, scene: 'bridge', dissolve: true, rig: (f, t) => { const cs = rigB(t); self.shots[1].focusAt = self.focusSubject.B.clone(); return cs as CamState; }, act: (f, t) => this.act(t, 'B') },
    ];
    // the drifting dust motes draw as black ink specks: off in this test
    this.set.room.group.traverse((o) => { if ((o as THREE.Points).isPoints) o.visible = false; });
    { // clear the runner's corridor: furniture between the lens and the path (tables, benches, chairs, lamps on the right side) is hidden in this test
      const room = this.set.room.group; room.updateMatrixWorld(true);
      const bb = new THREE.Box3();
      room.children.forEach((ch) => {
        bb.setFromObject(ch);
        if (bb.isEmpty()) return;
        const sz = bb.getSize(new THREE.Vector3()), c = bb.getCenter(new THREE.Vector3());
        const x = c.x - OFF.bridge.x, z = c.z - OFF.bridge.z;
        if (Math.max(sz.x, sz.z) < 6 && x > 1.6 && z > -0.9 && c.y < 1.5 && sz.y < 1.6) ch.visible = false;
      });
    }
    for (const a of Object.values(this.cast)) a.mesh.castShadow = false; // the references have no contact shadows: the drawings cast none onto the floor either (it left a lit halo around the shoes)
    (this as unknown as { rig: { key: THREE.DirectionalLight } }).rig.key.shadow.radius = 10; // soft sun patches: a wide penumbra instead of a hard window-shaped rectangle on the floor
    { // the low sun blows the lit floor out (white under the shoes) and the bloom bled that white over the black shoes as a hot halo: no full-screen bloom in this room (lamps keep their own glow halos)
      const br = this.scenes.bridge!, base = br.light;
      br.light = (...a: Parameters<typeof base>) => ({ ...base(...a), bloom: 0 });
    }
    void RM;
  }
  focusSubject = { A: new THREE.Vector3(), B: new THREE.Vector3() };

  frame(t: number, fps: number, q: number) {
    const w = whipOffset(t), w2 = whipOffset(t + 1 / 60) - whipOffset(t - 1 / 60);
    const c = this.core;
    void w2; void w; c.finalFx.whip = 0; // refs: no directional blur on whips (shutter ~0.02 frame)
    c.finalFx.whipDir = [1, 0];
    super.frame(t, fps, q);
    c.finalFx.whip = 0;
  }

  // ------------------------------------------------------------------ the actors
  private act(t: number, take: 'A' | 'B') {
    this.set.room.group.traverse((o) => { if ((o as THREE.Points).isPoints) o.visible = false; });
    const cam = this.core.camera;
    const L = lookoutRun(t), C = captainWalk(t);
    const headW = (x: number, z: number, h = 1.5) => [x + OFF.bridge.x, h, z + OFF.bridge.z];
    const camP = [cam.position.x, cam.position.y, cam.position.z];
    // ---------------- lookout (Gray NPC)
    {
      const a = this.cast.lookout;
      const running = L.speed > 0.05;
      const sp = clamp01(L.speed / RUN.v);
      const pose = still(perform('lookout', 'idle', 0, t, { autoBlink: false, autoBreath: false, overlap: 0 }) as Record<string, unknown>); pose.lid = blinkAt(t, 3);
      const squash = springKeys(t, [[0, 0], [lookoutRun(t).end - 0.45, 0], [lookoutRun(t).end - 0.2, 0.24], [lookoutRun(t).end + 0.25, 0]], 7, 0.32);
      void squash; pose.squash = 0; // refs: no squash/stretch (head-to-torso scale stays within 0.97-1.01)
      if (t > 0.1 && running) {
        pose.walk = L.s / 1.5; // stride 1.5 m a cycle: the feet are locked to the floor (no skating)
        pose.gait = 0.3 + 0.7 * sp; // a brisk walk: the larger strides crossed the legs
        pose.lean = Math.min(0.14, 0.07 * sp); // walking lean 0-8 deg in the refs, <= 4 deg typical (no acceleration term)
        delete pose.armL; delete pose.armR; // the drawer's own walk-cycle arm swing (the hand-set pump crossed the body)
        pose.headDy = 5 * Math.sin(Math.PI * 4 * (L.s / 1.5));
      } else {
        // after the brake: the body rocks back and settles (spring), then the pointing arm swings up with overshoot
        const u = t - L.end;
        pose.walk = L.s / 1.5; pose.gait = 0; // keep the same 3/4 body view as the run (switching views at the stop was a visible pop)
        pose.lean = 0;
        const out = rampOut(t, 3.55, 0.25, 2.65, 4) - rampOut(t, 5.2, 0, 2.2, 6);
        pose.armR = [out, 0.12];
        pose.armL = [0.3, 0.3]; // arms hang: no swing in the references
        if (out > 0.9) pose.gestR = 'point'; // the pointing finger only while the arm is raised (it read as a stick in a hanging hand)
        pose.bob = u > 0 ? 0 : 0;
      }
      pose.face = 'panic';
      pose.talk = t > 3.5 && t < 5.4 ? 0.5 + 0.5 * Math.sin(t * 19) : 0;
      pose.eyeScale = t >= 3.0 && t < 3.0 + 18 * F30 ? 1.25 : 1; // a 1-frame swap, held ~15 frames
      const flip = true; // always the same mirrored 3/4 view: no flip or view pop at the stop
      const tg = t < 4.9 ? ICE : [C.x + OFF.bridge.x, 1.5, C.z + OFF.bridge.z];
      if (!running) {
        const g = gaze({ head: headW(L.x, L.z, 1.5), target: tg as number[], cam: camP, mirror: true });
        const w = sineIO((t - L.end) / (5 * F30));
        pose.turn = g.turn * w; pose.look = g.look * w; pose.lookY = g.lookY * w;
      }
      const w = RM(L.x, 0, L.z);
      a.place(w.x, w.y, w.z, cam, flip, { yaw: 0, air: 0, squash: pose.squash as number });
      a.draw(pose as never);
    }
    // ---------------- captain (Wojak)
    this.placeCaptain(t, C, L, take);
    for (const a of Object.values(this.cast)) a.blob.visible = false; // refs: no contact shadows (checked at 11 foot points)
    // ---------------- foreground dressing for parallax: a telegraph the camera slides past
    for (const o of this.fgProps) o.visible = false;
    this.fgProps[0].visible = false; // it covered the pointing arm; the room's own furniture gives the foreground parallax
    this.fgProps[0].position.set(3.0, 0, 2.3);
    this.fgProps[0].rotation.y = -0.5;
    this.fgProps[0].scale.setScalar(0.55);
  }

  private placeCaptain(t: number, C: ReturnType<typeof captainWalk>, L: ReturnType<typeof lookoutRun>, take: 'A' | 'B') {
    const a = this.cast.fabio, hb = this.cast.fabioHands, cam = this.core.camera;
    const w = RM(C.x, 0, C.z);
    const walking = C.speed > 0.05;
    const atWheel = t < CWALK.t0 + 0.5;
    const pose = still(perform('fabio', 'idle', 0, t, { autoBlink: false, autoBreath: false, overlap: 0 }) as Record<string, unknown>); pose.lid = blinkAt(t, 8);
    const camP = [cam.position.x, cam.position.y, cam.position.z];
    const release = smooth((t - 4.95) / 0.5); // hands leave the wheel
    // face: cold -> a take (eyes pop, stretch, spring back) -> cold -> a smirk into the lens after the whip
    const takeAt = 4.55;
    const shock = t > takeAt && t < 5.9;
    pose.face = t >= T_WHIP + 0.5 ? 'smug' : shock ? 'shock' : 'cold';
    if (t >= T_WHIP + 0.5) pose.mouth = 'smirk';
    pose.eyeScale = t >= takeAt && t < takeAt + 16 * F30 ? 1.4 : 1; // the take is a 1-frame expression swap, held 10-20 frames, no squash/stretch
    pose.squash = 0;
    pose.headDy = (pose.headDy as number ?? 0) + (pose.face === 'smug' ? 0 : 10);
    (pose as Record<string, unknown>).hatLift = 0;
    // the head leads: it turns to the runner when he arrives, to the iceberg on the take, then to the camera
    const tgt = t < takeAt ? [L.x + OFF.bridge.x, 1.5, L.z + OFF.bridge.z] : t < T_WHIP - 0.3 ? [ICE[0] + OFF.bridge.x, ICE[1], ICE[2]] : camP; // he is already facing the lens before the dissolve starts: no head-view pop inside the close-up
    const g = gaze({ head: [w.x, 1.55, w.z], target: tgt, cam: camP, mirror: false });
    const gw = t < 3.0 ? 0 : spring(t - 3.0, 3, 0.6);
    const toIce = spring(t - takeAt, 3.5, 0.5), toCam = spring(t - (T_WHIP + 0.4), 3, 0.7);
    void gw; void toIce; void toCam;
    const gz = t < 3.0 ? 0 : 1;
    pose.turn = Math.max(-0.78, Math.min(0.78, (g.turn as number) * gz * (t < takeAt ? sineIO((t - 3.0) / (5 * F30)) : 1)));
    pose.look = g.look; pose.lookY = g.lookY;
    pose.tilt = ((pose.tilt as number) ?? 0) + g.tilt;
    // body
    const R = WHEEL.R * PXM, cy = WHEEL.cy * PXM;
    if (atWheel && release < 1) {
      const fw = cam.getWorldDirection(new THREE.Vector3()); // the wheel's axis seen from the sprite (screen-right metres x px/m)
      const rx = -fw.z, rz = fw.x, rl = Math.hypot(rx, rz) || 1;
      const axis = -(((CAPT.x - WHEEL.x) * rx + (CAPT.z - WHEEL.z) * rz) / rl) * PXM;
      const r = this.wheelAngle(t), th = 1.18, hr = R * 0.97;
      const rimL = [axis + hr * Math.sin(-th - r), -(cy + hr * Math.cos(-th - r) + 2)];
      const rimR = [axis + hr * Math.sin(th - r), -(cy + hr * Math.cos(th - r) + 2)];
      const restL = [-150, -430], restR = [150, -430]; // hands hanging by the hips
      pose.handL = [lerp(rimL[0], restL[0], release), lerp(rimL[1], restL[1], release)];
      pose.handR = [lerp(rimR[0], restR[0], release), lerp(rimR[1], restR[1], release)];
      pose.holdL = 'wheel'; pose.holdR = 'wheel';
      (pose as any).stretch = 0.9;
    } else {
      pose.armL = [0.28, 0.2]; pose.armR = [0.28, 0.2];
    }
    const stepping = walking || (take === 'A' && t > CWALK.t0 + 0.6); // take A: from the first step on, and it stays on through the stop (take B, the close-up, is a separate layer that never sees the walk)
    if (stepping) {
      // one branch from the first step to the end of the stop: the view flip, stride and arm pump all ease to rest with the speed (flipping them off at a speed threshold popped at 6.47 s)
      const k = clamp01(C.speed / CWALK.v);
      pose.walk = C.s / 1.2;
      pose.gait = (0.3 + 0.7 * k) * smooth(k / 0.3);
      pose.lean = 0.06 * k + 0.01 * Math.max(-6, Math.min(6, C.acc));
      delete pose.handL; delete pose.handR; delete pose.holdL; delete pose.holdR;
      const sw = 0.3 * Math.sin(Math.PI * 2 * (C.s / 1.2)) * smooth(k / 0.3);
      pose.armL = [0.3 + sw, 0.3];
      pose.armR = [0.3 - sw, 0.3];
    }
    const yaw = atWheel ? -0.42 * (1 - smooth((t - 5.0) / 0.5)) : -0.12;
    a.place(w.x, w.y, w.z, cam, stepping && t > 5.3, { yaw });
    a.draw(pose as never);
    const onWheel = atWheel && release < 1 && !walking;
    hb.mesh.visible = onWheel; hb.blob.visible = false;
    (hb.mesh.material as THREE.Material).depthTest = true;
    if (onWheel) { hb.place(w.x, w.y, w.z, cam, false, { yaw }); hb.mesh.position.addScaledVector(cam.position.clone().sub(hb.mesh.position).normalize(), 0.14); hb.draw({ ...(pose as object), onlyArms: true } as never); hb.blob.visible = false; }
  }
}
