// R11: the measured motion recipe as small reusable pieces (docs/motion/*.md, src/engine/kit/camera_ref.ts).
//  - a camera is a list of MOVES, each with one measured velocity class (decay / ramp / bell / drift) over an aim point, a distance, an azimuth, a height and a lens
//  - whips ride inside the 0.28 s dissolves (0.42 s per side, ~0.36 frame widths, ~2.7 deg roll, no blur)
//  - characters are held still; time for the drawings is quantised to 30 fps; blinks are hard 2-frame lines; takes are 1-frame expression swaps
import * as THREE from 'three';
import { CamState } from '../../engine/kit/camera';
import { REF_CAMERA, profileFromSpeedTable } from '../../engine/kit/camera_ref';
import { clamp01, lerp, outCubic } from '../../engine/kit/motion';

export const F30 = 1 / 30;
export const q30 = (t: number) => Math.floor(t * 30 + 1e-4) / 30;
export const sineIO = (x: number) => 0.5 - 0.5 * Math.cos(Math.PI * clamp01(x));
/** arm moves: 4 frames (30 fps) outCubic, no ringing */
export const rampOut = (t: number, t0: number, a: number, b: number, frames = 4) => a + (b - a) * outCubic((t - t0) / (frames * F30));

/** a hard 2-frame blink (no in-between lids), pseudo-random intervals 0.6-1.6 s, 30% doubles */
export const blinkAt = (t: number, seed: number) => {
  let u = 0.4 + 0.5 * ((seed * 0.37) % 1);
  for (let i = 0; i < 60 && u < t + 0.2; i++) {
    const h = (n: number) => { const x = Math.sin(n * 127.1 + seed * 311.7) * 43758.5453; return x - Math.floor(x); };
    if (t >= u && t < u + 2 * F30) return 1;
    if (h(i * 3.1) < 0.3 && t >= u + 5 * F30 && t < u + 7 * F30) return 1;
    u += 0.6 + 1.0 * h(i * 7.7 + 1);
  }
  return 0;
};
/** a held pose: only the face and the eyes move */
export const still = (p: Record<string, unknown>) => { for (const k of ['sway', 'dx', 'dy', 'bob', 'breath', 'lean', 'tilt', 'headDx', 'headDy', 'armsFlop', 'squash']) delete p[k]; return p; };

// ------------------------------------------------------------------------------------------------ camera
export type Cls = 'decay' | 'ramp' | 'bell' | 'drift';
const prof: Record<Cls, (u: number) => number> = {
  decay: profileFromSpeedTable(REF_CAMERA.speedCurve.decay),
  ramp: profileFromSpeedTable(REF_CAMERA.speedCurve.ramp),
  bell: profileFromSpeedTable(REF_CAMERA.speedCurve.bell),
  drift: profileFromSpeedTable(REF_CAMERA.speedCurve.drift),
};
export const PROF = prof;
type N3 = [number, number, number];
/** a camera pose around an aim point: distance d toward the lens at azimuth az (deg, 0 = camera on +z looking toward -z, + swings to +x), height dy above the aim, vertical lens fov */
export interface P { aim: N3 | ((t: number) => N3); d: number; az: number; dy: number; fov: number; roll?: number }
export interface Seg { t0: number; t1: number; cls: Cls; a: P; b: P }
const aimOf = (p: P, t: number): N3 => (typeof p.aim === 'function' ? p.aim(t) : p.aim);
export interface RigOpts { whipOut?: number; whipIn?: number; focus?: number; aperture?: number; focusAt?: (t: number) => N3; off?: THREE.Vector3; clampY?: number }
export const WHIP_D = 0.42;
/** the whip's pan offset 0..1 for an outgoing (ramp up) or incoming (decay down from 1) side */
export const whipOutAmt = (t: number, tEnd: number) => (t < tEnd - WHIP_D ? 0 : prof.ramp(clamp01((t - (tEnd - WHIP_D)) / WHIP_D)));
export const whipInAmt = (t: number, tStart: number) => (t >= tStart + WHIP_D ? 0 : 1 - prof.decay(clamp01((t - tStart) / WHIP_D)));

/** the rig of one take: eval the move list (holds clamp at the ends), then the whip on either side */
export function makeRig(segs: Seg[], tStart: number, tEnd: number, o: RigOpts = {}) {
  return (t: number): CamState => {
    let s = segs[0];
    for (const x of segs) { if (t >= x.t0) s = x; }
    const u = clamp01((t - s.t0) / (s.t1 - s.t0));
    const e = prof[s.cls](u);
    const A = aimOf(s.a, t), B = aimOf(s.b, t);
    const aim = A.map((v, i) => lerp(v, B[i], e)) as N3;
    const d = lerp(s.a.d, s.b.d, e), az = s.a.az + (((s.b.az - s.a.az + 540) % 360) - 180) * e, dy = lerp(s.a.dy, s.b.dy, e), fov = lerp(s.a.fov, s.b.fov, e), roll = lerp(s.a.roll ?? 0, s.b.roll ?? 0, e);
    const ar = (az * Math.PI) / 180;
    const pos = new THREE.Vector3(aim[0] + Math.sin(ar) * d, aim[1] + dy, aim[2] + Math.cos(ar) * d);
    if (o.clampY !== undefined) pos.y = Math.max(pos.y, o.clampY);
    let tgt = new THREE.Vector3(aim[0], aim[1], aim[2]);
    let w = 0;
    if (o.whipOut) w += o.whipOut * whipOutAmt(t, tEnd);
    if (o.whipIn) w -= o.whipIn * whipInAmt(t, tStart);
    if (w !== 0) {
      const fw = tgt.clone().sub(pos), dist = fw.length();
      const right = fw.clone().normalize().cross(new THREE.Vector3(0, 1, 0)).normalize();
      const widthAtAim = 2 * Math.tan((fov * Math.PI) / 360) * (9 / 16) * dist;
      tgt = tgt.addScaledVector(right, w * 0.36 * widthAtAim);
    }
    const off = o.off ?? new THREE.Vector3();
    const fa = o.focusAt ? o.focusAt(t) : aim;
    const focus = o.focus ?? Math.max(0.3, new THREE.Vector3(fa[0], fa[1], fa[2]).distanceTo(pos));
    return { pos: pos.add(off), tgt: tgt.add(off), fov, roll: ((roll * Math.PI) / 180) + w * 0.047, focus, aperture: o.aperture ?? 0.12 };
  };
}
