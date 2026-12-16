// Camera kit (round 8, agent "camera"). Pure functions of time: every rig is `(t) => CamState`, t = seconds since the shot started.
// All numbers come from teardown/camera_spec.md (measured on the five 1080x1920 references jar/japan/cashier/tickets/memory):
//  - every shot moves (91% push/pull/pan/tilt, 9% locked), 52% push, 26% pull, 14% pan/tilt;
//  - three shot-level motion profiles: soft drift (about linear), whip-in (fast, settles in 45% of the shot), whip-out (slow, then accelerates into the cut);
//  - lenses are wide: median vertical FOV about 75 degrees (rooms 70-95), tight shots are made by getting close, not by a long lens;
//  - handheld is a slow sway (0.3-1 Hz) plus a little 1-3 Hz, almost nothing above 3 Hz;
//  - backgrounds are 20-40% soft: depth of field is always on, racks happen ~1.3 times a minute.
// CamState is a superset of the films' `Cam` ({pos, tgt, fov, roll}) so existing films can use any rig as is; focus / aperture go to Core.view().
import * as THREE from 'three';

type V3 = THREE.Vector3;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const DEG = Math.PI / 180;

// ------------------------------------------------------------------------------------------------ types
/** A camera: vertical `fov` in degrees, `roll` in radians (like the films' Cam), `focus` metres, `aperture` in Core units (see apertureFor). */
export interface CamState {
  pos: V3;
  tgt: V3;
  fov: number;
  roll: number;
  focus: number;
  aperture: number;
}
export type Rig = (t: number) => CamState;
export type Profile = (u: number) => number;

/** What the camera looks at. `pos` = the point on the floor under it (or the prop's base), `height` = how tall it is, `facing` = yaw (rad) of
 *  its front: 0 faces +z, pi/2 faces +x. `aim` = the height fraction the camera aims at (default by shot size). */
export interface Subject {
  pos: V3;
  height: number;
  facing?: number;
  /** head diameter in metres (default 0.26 x height: a person; use stumbleSubject() for the client's characters, whose heads are big) */
  head?: number;
  /** height of the head's centre as a fraction of `height` (default 0.9) */
  headY?: number;
  /** force the aim height (fraction of height) and skip the head-based composition */
  aim?: number;
}
/** The client's Stumble characters: the head (without the hat) is about a third of the figure's height and sits at the top. */
export const stumbleSubject = (pos: V3, height = 1.7, facing = 0): Subject => ({ pos, height, facing, head: height * 0.33, headY: 0.78 });

/** A camera placed relative to a subject (orbit coordinates). az 0 = in front of it, + = to its right; el + = camera above. */
export interface Frame {
  dist: number;
  az: number; // degrees
  el: number; // degrees
  fov: number; // degrees, vertical
  roll: number; // degrees
  off: [number, number, number]; // aim offset in subject space: right, up, forward (metres)
  aimY: number; // aim height as a fraction of subject height
}

// ------------------------------------------------------------------------------------------------ easing library
/** Exact CSS-style cubic bezier (x1,y1,x2,y2), solved by Newton + bisection. */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number): Profile {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const X = (s: number) => ((ax * s + bx) * s + cx) * s;
  const Y = (s: number) => ((ay * s + by) * s + cy) * s;
  const dX = (s: number) => (3 * ax * s + 2 * bx) * s + cx;
  return (u: number) => {
    const x = clamp01(u);
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let s = x;
    for (let i = 0; i < 6; i++) {
      const e = X(s) - x;
      if (Math.abs(e) < 1e-6) return Y(s);
      const d = dX(s);
      if (Math.abs(d) < 1e-6) break;
      s -= e / d;
    }
    let lo = 0, hi = 1;
    s = x;
    for (let i = 0; i < 40; i++) {
      const e = X(s);
      if (Math.abs(e - x) < 1e-6) break;
      if (e < x) lo = s; else hi = s;
      s = (lo + hi) / 2;
    }
    return Y(s);
  };
}

/** The eases fitted to the references (teardown/camera_spec.md: median normalised zoom curve of 72 push/pull shots, clustered).
 *  Each is a unit profile 0..1 over the move. `drift` etc are for a whole shot; `settle` is a whip-in's arrival. */
export const EASE = {
  /** 22% of moves: near linear drift (bezier fit .7,.7,.6,.8, residual 0.001) */
  drift: cubicBezier(0.7, 0.7, 0.6, 0.8),
  /** 36%: arrives fast and settles, 90% done at 45% of the shot (bezier fit .5,1,.3,.9) */
  whipIn: cubicBezier(0.5, 1.0, 0.3, 0.9),
  /** 32%: crawls, then accelerates out into the cut (fit .7,.1,.8,0) */
  whipOut: cubicBezier(0.7, 0.1, 0.8, 0.0),
  /** 10%: late S (fit .7,0,.3,1) */
  lateS: cubicBezier(0.7, 0.0, 0.3, 1.0),
  linear: (u: number) => clamp01(u),
  sine: (u: number) => 0.5 - 0.5 * Math.cos(Math.PI * clamp01(u)),
  cubic: (u: number) => { const c = clamp01(u); return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2; },
  /** hold at 0, then a quick snap to 1 in the last fraction `k` of the move (a snap zoom / whip arrival) */
  snap: (k = 0.25): Profile => (u) => { const c = clamp01((clamp01(u) - (1 - k)) / k); return c * c * c * (c * (c * 6 - 15) + 10); },
};
export type EaseName = 'drift' | 'whipIn' | 'whipOut' | 'lateS' | 'linear' | 'sine' | 'cubic';
const profileOf = (p: EaseName | Profile): Profile => (typeof p === 'function' ? p : (EASE[p] as Profile));

// ------------------------------------------------------------------------------------------------ lens
/** Portrait full-frame equivalent: 36 mm tall sensor (the long side of a 24x36 frame). 23 mm = 76 deg (the measured median), 15 mm = 100 deg. */
export const mmToFov = (mm: number) => 2 * Math.atan(18 / mm) / DEG;
export const fovToMm = (fov: number) => 18 / Math.tan((fov * DEG) / 2);
/** The measured lens classes (vertical FOV, degrees). */
export const LENS = { ultra: 100, wide: 76, normal: 55, tele: 32, macro: 26 } as const;
export const hfov = (vfov: number, aspect = 9 / 16) => 2 * Math.atan(Math.tan((vfov * DEG) / 2) * aspect) / DEG;

// ------------------------------------------------------------------------------------------------ shot size, angle
export type ShotSize = 'ECU' | 'CU' | 'MS' | 'MWS' | 'FULL' | 'WS' | 'EWS' | 'INS';
/** Shot sizes are defined by the head, as an editor sees them: the head's diameter as a fraction of the frame HEIGHT (measured: detected heads are 0.13 of the
 *  frame width median = 0.23 of its height; CU 0.45-0.6, MS 0.2-0.28, WS 0.05-0.1). INS (an insert on a prop) is defined by the object: it fills 70% of the frame. */
export const HEAD_FRAC: Record<ShotSize, number> = { ECU: 1.0, CU: 0.5, MS: 0.24, MWS: 0.16, FULL: 0.1, WS: 0.06, EWS: 0.016, INS: 0 };
/** Where the head's centre sits, measured from the top of the frame (fraction of the frame height), per size: the eyeline sits in the upper half in the references. */
export const HEAD_FROM_TOP: Record<ShotSize, number> = { ECU: 0.45, CU: 0.4, MS: 0.3, MWS: 0.27, FULL: 0.2, WS: 0.5, EWS: 0.5, INS: 0.5 };
export const INSERT_FILL = 0.7;
export type AngleClass = 'eye' | 'low' | 'high' | 'top' | 'dutch' | 'worm';
/** Camera elevation (deg, + above) and roll (deg) per angle class: eye 0..4, low -14..-28, high 25..40, top-down 82..86 (never 90: the film's up vector is world y). */
export const ANGLE: Record<AngleClass, { el: number; roll: number }> = {
  eye: { el: 2, roll: 0 },
  low: { el: -20, roll: 0 },
  worm: { el: -38, roll: 0 },
  high: { el: 32, roll: 0 },
  top: { el: 84, roll: 0 },
  dutch: { el: 4, roll: 10 },
};

/** Camera distance that frames `visibleHeight` of vertical extent. */
export const distanceFor = (visibleHeight: number, fov: number) => visibleHeight / (2 * Math.tan((fov * DEG) / 2));

/** The visible height (metres at the subject) that makes `size` on this subject. */
export function visibleHeight(s: Subject, size: ShotSize): number {
  if (size === 'INS') return s.height / INSERT_FILL;
  return (s.head ?? s.height * 0.26) / HEAD_FRAC[size];
}

/** A Frame for a shot size / angle / lens on a subject. Composition: the head centre lands at HEAD_FROM_TOP[size] of the frame height. */
export function frameFor(s: Subject, size: ShotSize, angle: AngleClass = 'eye', fov: number = LENS.wide, az = 0): Frame {
  const a = ANGLE[angle];
  const vis = visibleHeight(s, size);
  let aimY: number;
  if (s.aim !== undefined) aimY = s.aim;
  else if (size === 'INS') aimY = 0.5;
  else if (size === 'WS' || size === 'EWS') aimY = 0.5;
  else aimY = (s.headY ?? 0.9) - ((0.5 - HEAD_FROM_TOP[size]) * vis) / s.height;
  return { dist: distanceFor(vis, fov), az, el: a.el, fov, roll: a.roll, off: [0, 0, 0], aimY };
}

function frameToState(s: Subject, f: Frame): { pos: V3; tgt: V3 } {
  const fa = s.facing ?? 0;
  const c = Math.cos(fa), sn = Math.sin(fa);
  // subject space (right, up, forward) -> world; forward = (sin fa, 0, cos fa), right = (cos fa, 0, -sin fa)
  const toWorld = (r: number, u: number, fw: number) => V(r * c + fw * sn, u, -r * sn + fw * c);
  const aim = s.pos.clone().add(V(0, f.aimY * s.height, 0)).add(toWorld(f.off[0], f.off[1], f.off[2]));
  const az = f.az * DEG, el = f.el * DEG;
  const d = toWorld(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
  return { pos: aim.clone().addScaledVector(d, f.dist), tgt: aim };
}

const lerpFrame = (a: Frame, b: Frame, k: number): Frame => ({
  // distance interpolates geometrically: a constant percentage per second, which is how the references' push measures
  dist: a.dist * Math.pow(b.dist / a.dist, k),
  az: lerp(a.az, b.az, k),
  el: lerp(a.el, b.el, k),
  fov: lerp(a.fov, b.fov, k),
  roll: lerp(a.roll, b.roll, k),
  off: [lerp(a.off[0], b.off[0], k), lerp(a.off[1], b.off[1], k), lerp(a.off[2], b.off[2], k)],
  aimY: lerp(a.aimY, b.aimY, k),
});

// ------------------------------------------------------------------------------------------------ depth of field
/** Blur classes measured from the references (edge-width statistics, teardown/camera_spec.md). blurK = blur radius in px (1080 wide) x metres:
 *  radius(d) = blurK * |1/d - 1/focus|.  A background 8 m behind a subject at 2 m: |0.5-0.125| = 0.375 -> shallow 22 px, medium 11 px. */
export const DOF = { deep: 0, medium: 30, shallow: 60, macro: 130 } as const;
export type DofClass = keyof typeof DOF;
/** Core's circle of confusion is |1/d - 1/focus| * aperture, capped at 1 = uMaxR pixels (10 px at scale 1 today). */
export const apertureFor = (blurK: number, uMaxR = 10) => blurK / uMaxR;
/** The blur radius in px (1080 wide) at distance d for a state, as Core's formula gives it (cap = Core's uMaxR, 10 today; pass Infinity for the uncapped, wanted value). */
export const blurRadiusPx = (c: CamState, d: number, cap = 10) => Math.min(cap, Math.abs(1 / Math.max(d, 0.05) - 1 / Math.max(c.focus, 0.05)) * c.aperture * 10);

// ------------------------------------------------------------------------------------------------ deterministic band noise (for handheld)
function hashf(n: number) { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123; return s - Math.floor(s); }
/** Sum of `n` sinusoids with seeded frequencies in [f0, f1] Hz, seeded phases; unit RMS. Pure function of t. */
export function bandNoise(t: number, seed: number, f0: number, f1: number, n = 4): number {
  let s = 0;
  for (let i = 0; i < n; i++) {
    const f = lerp(f0, f1, (i + hashf(seed * 13.7 + i * 3.1)) / n);
    s += Math.sin(2 * Math.PI * f * t + hashf(seed * 7.3 + i * 11.9) * 6.2832);
  }
  return s / Math.sqrt(n / 2);
}

// ------------------------------------------------------------------------------------------------ handheld
/** The measured handheld: RMS per band as degrees (yaw, pitch, roll) of camera rotation at amount = 1, and per cent of the distance (the dolly sway).
 *  (teardown/camera_spec.md: tx 3.7 px / ty 5.4 px at 0.3-1 Hz, 0.9 / 1.2 px at 1-3 Hz, ~0.2 px above 3 Hz, on a 1080 px frame at ~75 deg.) */
export const HANDHELD = {
  bands: [
    { f0: 0.3, f1: 1.0, yaw: 0.17, pitch: 0.24, roll: 0.15, dolly: 0.017 },
    { f0: 1.0, f1: 3.0, yaw: 0.035, pitch: 0.045, roll: 0.06, dolly: 0.0045 },
    { f0: 3.0, f1: 8.0, yaw: 0.008, pitch: 0.012, roll: 0.03, dolly: 0.001 },
  ],
} as const;

export interface HandheldOpts { amount?: number; seed?: number }
/** Wrap a rig with handheld. amount 1 = the references' typical; 0 = off; 2-3 = a "running" shake. Rotation scales with the lens (a deg of yaw is the same angle on any lens,
 *  but the measured motion is a fraction of the frame, so it is scaled by fov/76). */
export function handheld(rig: Rig, o: HandheldOpts = {}): Rig {
  const k = o.amount ?? 1, seed = o.seed ?? 1;
  return (t) => {
    const c = rig(t);
    if (k === 0) return c;
    const fw = c.tgt.clone().sub(c.pos);
    const dist = fw.length();
    fw.normalize();
    const right = fw.clone().cross(V(0, 1, 0));
    if (right.lengthSq() < 1e-8) right.set(1, 0, 0);
    right.normalize();
    const up = right.clone().cross(fw).normalize();
    let yaw = 0, pitch = 0, roll = 0, dolly = 0;
    HANDHELD.bands.forEach((b, i) => {
      yaw += bandNoise(t, seed * 10 + i, b.f0, b.f1) * b.yaw;
      pitch += bandNoise(t, seed * 10 + 3 + i, b.f0, b.f1) * b.pitch;
      roll += bandNoise(t, seed * 10 + 6 + i, b.f0, b.f1) * b.roll;
      dolly += bandNoise(t, seed * 10 + 9 + i, b.f0, b.f1) * b.dolly;
    });
    const sc = (k * c.fov) / LENS.wide;
    const tgt = c.tgt.clone().addScaledVector(right, Math.tan(yaw * sc * DEG) * dist).addScaledVector(up, Math.tan(pitch * sc * DEG) * dist);
    const pos = c.pos.clone().addScaledVector(fw, dolly * k * dist);
    return { ...c, pos, tgt, roll: c.roll + roll * k * DEG };
  };
}

// ------------------------------------------------------------------------------------------------ core rigs
export interface MoveOpts {
  dur: number;
  ease?: EaseName | Profile;
  /** handheld amount (default 1); 0 = locked off */
  hand?: number;
  seed?: number;
  /** depth of field */
  dof?: DofClass | number;
  /** focus on the aim point (default) or at this distance */
  focus?: number;
}

function finish(s: Subject, base: (t: number) => Frame, o: MoveOpts): Rig {
  const dofK = typeof o.dof === 'number' ? o.dof : DOF[o.dof ?? 'medium'];
  const rig: Rig = (t) => {
    const f = base(t);
    const { pos, tgt } = frameToState(s, f);
    const focus = o.focus ?? pos.distanceTo(tgt);
    return { pos, tgt, fov: f.fov, roll: f.roll * DEG, focus, aperture: apertureFor(dofK) };
  };
  return o.hand === 0 ? rig : handheld(rig, { amount: o.hand ?? 1, seed: o.seed ?? 1 });
}

/** The general move: interpolate subject-relative frame a -> b over `dur` with an ease. Every named rig below is this with chosen frames. */
export function moveRig(s: Subject, a: Frame, b: Frame, o: MoveOpts): Rig {
  const ease = profileOf(o.ease ?? 'drift');
  return finish(s, (t) => lerpFrame(a, b, ease(t / o.dur)), o);
}

/** Dolly in/out on a subject: `pct` = the apparent growth of the subject over the move (the references: push median +39%, pull median -37%, in 1.6 / 2.1 s). */
export function push(s: Subject, size: ShotSize, o: MoveOpts & { pct?: number; angle?: AngleClass; fov?: number; az?: number; azTo?: number }): Rig {
  const fov = o.fov ?? LENS.wide;
  const a = frameFor(s, size, o.angle ?? 'eye', fov, o.az ?? 0);
  const b = { ...a, dist: a.dist / (1 + (o.pct ?? 40) / 100), az: o.azTo ?? a.az };
  return moveRig(s, a, b, { ease: 'drift', ...o });
}
/** Dolly away: the inverse of push (pct = the apparent shrink, positive number). */
export function pull(s: Subject, size: ShotSize, o: MoveOpts & { pct?: number; angle?: AngleClass; fov?: number; az?: number }): Rig {
  const fov = o.fov ?? LENS.wide;
  const a = frameFor(s, size, o.angle ?? 'eye', fov, o.az ?? 0);
  const b = { ...a, dist: a.dist / (1 - (o.pct ?? 30) / 100) };
  return moveRig(s, a, b, { ease: 'drift', ...o });
}
/** Orbit around the subject by `deg` degrees of azimuth (references: 10-35 deg, usually with a small push). */
export function orbit(s: Subject, size: ShotSize, o: MoveOpts & { deg?: number; az0?: number; angle?: AngleClass; fov?: number; pct?: number; elTo?: number }): Rig {
  const fov = o.fov ?? LENS.wide;
  const a = frameFor(s, size, o.angle ?? 'eye', fov, o.az0 ?? -(o.deg ?? 25) / 2);
  const b = { ...a, az: (o.az0 ?? -(o.deg ?? 25) / 2) + (o.deg ?? 25), dist: a.dist / (1 + (o.pct ?? 12) / 100), el: o.elTo ?? a.el };
  return moveRig(s, a, b, { ease: 'drift', ...o });
}
/** Crane: the camera rises or sinks from elevation `el0` to `el1` (degrees) while keeping the aim: the establishing move (high wide, craning down to eye level). */
export function crane(s: Subject, size: ShotSize, o: MoveOpts & { el0: number; el1: number; fov?: number; pct?: number }): Rig {
  const fov = o.fov ?? LENS.wide;
  const a = { ...frameFor(s, size, 'eye', fov), el: o.el0 };
  const b = { ...a, el: o.el1, dist: a.dist / (1 + (o.pct ?? 20) / 100) };
  return moveRig(s, a, b, { ease: 'drift', ...o });
}
/** Truck / pan across: the aim point slides `meters` to the subject's right (negative: left) while the camera yaws with it. For reveals. */
export function truck(s: Subject, size: ShotSize, o: MoveOpts & { meters: number; angle?: AngleClass; fov?: number; pct?: number; follow?: number }): Rig {
  const fov = o.fov ?? LENS.wide;
  const a = frameFor(s, size, o.angle ?? 'eye', fov);
  const b = { ...a, off: [o.meters, 0, 0] as [number, number, number], dist: a.dist / (1 + (o.pct ?? 0) / 100) };
  return moveRig(s, a, b, { ease: 'drift', ...o });
}
/** Straight-down insert (a desk, a ticket, a wallet): camera at elevation 84, slowly pushing and turning. `spin` degrees of azimuth over the move. */
export function topDown(s: Subject, o: MoveOpts & { size?: ShotSize; pct?: number; spin?: number; fov?: number }): Rig {
  const fov = o.fov ?? LENS.wide;
  const a = { ...frameFor(s, o.size ?? 'INS', 'top', fov), az: -(o.spin ?? 14) / 2 };
  const b = { ...a, az: (o.spin ?? 14) / 2, dist: a.dist / (1 + (o.pct ?? 25) / 100) };
  return moveRig(s, a, b, { ease: 'drift', ...o });
}
/** Low-angle hero: camera near the floor looking up at the subject, pushing in. */
export function heroLow(s: Subject, o: MoveOpts & { size?: ShotSize; pct?: number; fov?: number; az?: number }): Rig {
  return push(s, o.size ?? 'MS', { angle: 'low', pct: 35, ...o });
}
/** Vertigo: dolly one way and zoom the other so the subject stays the same size and the world stretches. `amount` 0..1 of the fov range 76 -> 28. */
export function dollyZoom(s: Subject, size: ShotSize, o: MoveOpts & { fovA?: number; fovB?: number }): Rig {
  const fa = o.fovA ?? 28, fb = o.fovB ?? 90;
  const a = frameFor(s, size, 'eye', fa);
  const b = frameFor(s, size, 'eye', fb);
  return moveRig(s, a, b, { ease: 'sine', ...o });
}

// ------------------------------------------------------------------------------------------------ rack focus, dof layer
export interface FocusKey { t: number; focus: number }
/** Rack focus: focus distance keys, eased (references: ~1.3 racks a minute, ~1 s long, usually from a blurred foreground object to the subject). */
export function rackFocus(rig: Rig, keys: FocusKey[], o: { dof?: DofClass | number; ease?: EaseName | Profile } = {}): Rig {
  const ease = profileOf(o.ease ?? 'sine');
  const ks = [...keys].sort((x, y) => x.t - y.t);
  return (t) => {
    const c = rig(t);
    let f = ks[0].focus;
    for (let i = 0; i + 1 < ks.length; i++) {
      if (t >= ks[i].t) f = t >= ks[i + 1].t ? ks[i + 1].focus : lerp(ks[i].focus, ks[i + 1].focus, ease((t - ks[i].t) / (ks[i + 1].t - ks[i].t)));
    }
    if (t < ks[0].t) f = ks[0].focus;
    return { ...c, focus: f, aperture: o.dof !== undefined ? apertureFor(typeof o.dof === 'number' ? o.dof : DOF[o.dof]) : c.aperture };
  };
}
/** Change a rig's depth of field class. */
export const withDof = (rig: Rig, dof: DofClass | number, focus?: number): Rig => (t) => {
  const c = rig(t);
  return { ...c, aperture: apertureFor(typeof dof === 'number' ? dof : DOF[dof]), focus: focus ?? c.focus };
};
/** Tilt the horizon (dutch angle), eased in over `inDur` seconds. */
export const dutch = (rig: Rig, deg: number, inDur = 0): Rig => (t) => {
  const c = rig(t);
  return { ...c, roll: c.roll + deg * DEG * (inDur > 0 ? EASE.sine(t / inDur) : 1) };
};

// ------------------------------------------------------------------------------------------------ transitions: whips, snaps
export type WhipKind = 'zoom' | 'pan' | 'tilt';
export interface WhipOpts {
  kind?: WhipKind;
  /** the core of the whip in seconds (references: zoom 0.36-0.64 s incl. tail, pan 0.6-0.7; the accelerating core is about 0.3) */
  dur?: number;
  /** pan/tilt: how far, in frame widths (heights) per side; references' net pan 0.49 of the frame per transition = out + in, so 0.22 each side (peak 0.07 frame widths per frame) */
  amount?: number;
  /** +1 / -1: pan to the right/left or tilt up/down */
  dir?: number;
  /** zoom: the distance factor reached at the whip's peak (peak scale change 0.15 per frame at 1.6 over 0.32 s; references 0.08-0.18) */
  zoom?: number;
  total: number; // the shot's length, seconds (the whip-out lands at the end)
}
/** Adds a whip OUT at the end of the shot and/or a whip IN at its start (the move is the camera accelerating hard into the cut).
 *  The film puts a hard cut (or a 5-frame dissolve) where the whip-out ends and the next shot's whip-in begins, and gives the
 *  frames in the whip a long shutter: use `camSpeed()` for the subframe count. */
export function whip(rig: Rig, o: WhipOpts & { out?: boolean; in?: boolean }): Rig {
  const kind = o.kind ?? 'zoom', dur = o.dur ?? 0.32, dir = o.dir ?? 1;
  const amount = o.amount ?? 0.22, zoom = o.zoom ?? 1.6;
  return (t) => {
    const c = rig(t);
    // u runs 0 -> 1 into the cut (out) or 1 -> 0 away from it (in)
    let u = 0;
    if (o.out && t > o.total - dur) u = clamp01((t - (o.total - dur)) / dur);
    if (o.in && t < dur) u = Math.max(u, 1 - clamp01(t / dur));
    if (u <= 0) return c;
    const g = u * u * u; // accelerating: the whip is mostly in its last third
    const fw = c.tgt.clone().sub(c.pos);
    const dist = fw.length();
    if (kind === 'zoom') {
      const f = Math.pow(zoom, g); // distance divided by up to `zoom`
      const pos = c.tgt.clone().addScaledVector(fw, -1 / f);
      return { ...c, pos };
    }
    const fov = c.fov * DEG;
    const right = fw.clone().normalize().cross(V(0, 1, 0)).normalize();
    const up = right.clone().cross(fw.clone().normalize()).normalize();
    const w = kind === 'pan' ? 2 * Math.tan(fov / 2) * (9 / 16) : 2 * Math.tan(fov / 2);
    const shift = dir * amount * w * dist * g;
    const tgt = c.tgt.clone().addScaledVector(kind === 'pan' ? right : up, shift);
    return { ...c, tgt, roll: c.roll + (kind === 'pan' ? dir * 0.04 * g : 0) };
  };
}

/** A snap zoom (the references' "snap zoom" / punch-in): hold, then jump `pct` percent closer in `snapDur` seconds at time `at`. */
export function snapZoom(rig: Rig, at: number, pct = 35, snapDur = 0.18): Rig {
  return (t) => {
    const c = rig(t);
    const k = EASE.snap(1)(clamp01((t - at) / snapDur));
    const fw = c.tgt.clone().sub(c.pos);
    return { ...c, pos: c.tgt.clone().addScaledVector(fw, -1 / (1 + (pct / 100) * k)) };
  };
}

/** Run rig A until `at`, then rig B (times local to the shot; B's t restarts at 0 at `at`). With `blend` > 0 the aim, position and lens ease A->B inside the move. */
export function sequence(parts: { rig: Rig; dur: number }[], blend = 0): Rig {
  const starts: number[] = [];
  let acc = 0;
  for (const p of parts) { starts.push(acc); acc += p.dur; }
  return (t) => {
    let i = parts.length - 1;
    for (let j = 0; j < parts.length; j++) if (t < starts[j] + parts[j].dur) { i = j; break; }
    const c = parts[i].rig(t - starts[i]);
    if (blend > 0 && i + 1 < parts.length && t > starts[i + 1] - blend / 2) {
      const k = EASE.cubic((t - (starts[i + 1] - blend / 2)) / blend);
      const n = parts[i + 1].rig(Math.max(0, t - starts[i + 1]));
      return lerpState(c, n, k);
    }
    if (blend > 0 && i > 0 && t < starts[i] + blend / 2) {
      const k = EASE.cubic((t - (starts[i] - blend / 2)) / blend);
      return lerpState(parts[i - 1].rig(t - starts[i - 1]), c, k);
    }
    return c;
  };
}
export function lerpState(a: CamState, b: CamState, k: number): CamState {
  return { pos: a.pos.clone().lerp(b.pos, k), tgt: a.tgt.clone().lerp(b.tgt, k), fov: lerp(a.fov, b.fov, k), roll: lerp(a.roll, b.roll, k), focus: lerp(a.focus, b.focus, k), aperture: lerp(a.aperture, b.aperture, k) };
}

// ------------------------------------------------------------------------------------------------ cues for the film
/** Camera speed at t: degrees/second of aim rotation and fractional dolly speed. Use it to choose motion-blur subframes: whips measure 0.05-0.1 of the frame width per frame. */
export function camSpeed(rig: Rig, t: number, dt = 1 / 60): { degPerSec: number; zoomPerSec: number; framesPerFrame: number } {
  const a = rig(Math.max(0, t - dt)), b = rig(t + dt);
  const da = a.tgt.clone().sub(a.pos).normalize(), db = b.tgt.clone().sub(b.pos).normalize();
  const ang = Math.acos(Math.max(-1, Math.min(1, da.dot(db)))) / DEG / (2 * dt);
  const za = a.pos.distanceTo(a.tgt), zb = b.pos.distanceTo(b.tgt);
  const zoom = Math.abs(Math.log(za / zb)) / (2 * dt) + Math.abs(Math.log(a.fov / b.fov)) / (2 * dt);
  const fovH = hfov(b.fov);
  // frame widths per video frame (30 fps) the aim sweeps
  return { degPerSec: ang, zoomPerSec: zoom, framesPerFrame: ang / 30 / fovH };
}
/** Suggested motion-blur subframes (1..6) for a rig at t: still = 1, drift = 2, a whip = 6. */
export const blurSubframes = (rig: Rig, t: number) => {
  const s = camSpeed(rig, t);
  return Math.max(1, Math.min(6, Math.round(1 + s.framesPerFrame * 60 + s.zoomPerSec * 2.5)));
};

/** Convert a CamState to the films' Cam object (pos/tgt/fov/roll) plus Core.view() opts (focus, aperture). */
export const toCam = (c: CamState) => ({ pos: c.pos, tgt: c.tgt, fov: c.fov, roll: c.roll });
export const toViewOpts = (c: CamState) => ({ focus: c.focus, aperture: c.aperture });

// ------------------------------------------------------------------------------------------------ recipes
export type ShotKind =
  | 'hero_low_push' | 'cu_push' | 'cu_pull' | 'ecu_snap' | 'ms_drift' | 'ms_orbit' | 'ms_pull_reveal' | 'ws_establish_pull' | 'ws_crane_down'
  | 'ews_crane_down' | 'insert_macro_push' | 'insert_topdown' | 'topdown_wide' | 'ots_rack' | 'dutch_reaction' | 'whip_in_ms' | 'reveal_pan' | 'locked_hh';

export interface ShotRecipe {
  kind: ShotKind;
  size: ShotSize;
  angle: AngleClass;
  /** vertical FOV, degrees */
  fov: number;
  /** the move */
  move: 'push' | 'pull' | 'orbit' | 'crane' | 'truck' | 'topDown' | 'snap' | 'none';
  /** apparent growth (push), shrink (pull) in percent over the whole shot, at the reference length `refDur` */
  pct: number;
  ease: EaseName;
  /** reference length of this kind of shot in seconds and its usable range */
  refDur: number;
  durRange: [number, number];
  hand: number;
  dof: DofClass;
  /** relative frequency in the measured mix (sums to ~1) */
  weight: number;
  /** what in the references it copies */
  note: string;
}

export const RECIPES: Record<ShotKind, ShotRecipe> = {
  hero_low_push: { kind: 'hero_low_push', size: 'MS', angle: 'low', fov: 70, move: 'push', pct: 35, ease: 'drift', refDur: 2.2, durRange: [1.4, 3.5], hand: 1, dof: 'shallow', weight: 0.05, note: 'jar 6.0 s throne boss, low angle, slow push; tickets 0.0 s' },
  cu_push: { kind: 'cu_push', size: 'CU', angle: 'eye', fov: 66, move: 'push', pct: 28, ease: 'drift', refDur: 1.8, durRange: [0.9, 3.5], hand: 1, dof: 'shallow', weight: 0.06, note: 'cashier 2.5 s sweating face, tickets 1.5 s; reaction beats' },
  cu_pull: { kind: 'cu_pull', size: 'CU', angle: 'eye', fov: 66, move: 'pull', pct: 25, ease: 'whipOut', refDur: 1.6, durRange: [0.9, 3.0], hand: 1, dof: 'shallow', weight: 0.03, note: 'jar 5.0 s whole court, face pulling back into the cut' },
  ecu_snap: { kind: 'ecu_snap', size: 'ECU', angle: 'eye', fov: 60, move: 'snap', pct: 40, ease: 'drift', refDur: 1.0, durRange: [0.5, 1.6], hand: 1.3, dof: 'macro', weight: 0.03, note: 'japan 12.0 s eyes, jar 13.0 s frog eye: tiny, 0.5-1 s' },
  ms_drift: { kind: 'ms_drift', size: 'MS', angle: 'eye', fov: 76, move: 'push', pct: 18, ease: 'drift', refDur: 2.4, durRange: [1.2, 4.5], hand: 1, dof: 'medium', weight: 0.08, note: 'the bread and butter: medium two-shot with a slow push, handheld sway' },
  ms_orbit: { kind: 'ms_orbit', size: 'MS', angle: 'eye', fov: 74, move: 'orbit', pct: 12, ease: 'drift', refDur: 2.6, durRange: [1.5, 4.5], hand: 1, dof: 'medium', weight: 0.03, note: 'cashier 10.6 s trash can arc, memory 18.6 s: 15-35 degrees of arc with a small push' },
  ms_pull_reveal: { kind: 'ms_pull_reveal', size: 'MS', angle: 'eye', fov: 78, move: 'pull', pct: 35, ease: 'drift', refDur: 2.4, durRange: [1.2, 4.0], hand: 1, dof: 'medium', weight: 0.04, note: '26% of moves are pulls: start on a face or prop, pull back to show the room' },
  ws_establish_pull: { kind: 'ws_establish_pull', size: 'WS', angle: 'eye', fov: 80, move: 'pull', pct: 22, ease: 'drift', refDur: 3.0, durRange: [1.8, 5.0], hand: 1, dof: 'medium', weight: 0.09, note: 'japan 4.7 s office, memory 3.5 s street: wide room, many layers, slow pull' },
  ws_crane_down: { kind: 'ws_crane_down', size: 'WS', angle: 'high', fov: 78, move: 'crane', pct: 15, ease: 'drift', refDur: 2.8, durRange: [1.8, 5.0], hand: 1, dof: 'medium', weight: 0.06, note: 'jar 11.3 s balcony over the army: high wide craning down to the character' },
  ews_crane_down: { kind: 'ews_crane_down', size: 'EWS', angle: 'high', fov: 70, move: 'crane', pct: 25, ease: 'whipIn', refDur: 2.4, durRange: [1.5, 4.0], hand: 0.8, dof: 'deep', weight: 0.11, note: 'jar 24.2 s castle, cashier 17.1 s moon boat: huge landscape, soft descent' },
  insert_macro_push: { kind: 'insert_macro_push', size: 'INS', angle: 'low', fov: 52, move: 'push', pct: 30, ease: 'drift', refDur: 1.6, durRange: [0.8, 3.0], hand: 1, dof: 'macro', weight: 0.13, note: 'jar 0.8 s dragon head, tickets 5.0 s ticket close-up: object fills the frame, background blurred' },
  insert_topdown: { kind: 'insert_topdown', size: 'INS', angle: 'top', fov: 70, move: 'topDown', pct: 25, ease: 'drift', refDur: 1.7, durRange: [0.9, 3.0], hand: 0.8, dof: 'shallow', weight: 0.13, note: 'cashier 1.0 s ticket, 12.3 s wallet, japan 17.5 s desk: top-down, slow turn and push' },
  topdown_wide: { kind: 'topdown_wide', size: 'WS', angle: 'top', fov: 72, move: 'topDown', pct: 15, ease: 'drift', refDur: 2.2, durRange: [1.2, 4.0], hand: 0.8, dof: 'medium', weight: 0.04, note: 'cashier 45.3 s, jar 33.1 s top-down room' },
  ots_rack: { kind: 'ots_rack', size: 'MS', angle: 'eye', fov: 72, move: 'push', pct: 15, ease: 'drift', refDur: 2.2, durRange: [1.4, 4.0], hand: 1.2, dof: 'shallow', weight: 0.02, note: 'cashier 3.6 s: a foreground head/prop blurred, focus racks to the subject; use rackFocus()' },
  dutch_reaction: { kind: 'dutch_reaction', size: 'CU', angle: 'dutch', fov: 64, move: 'snap', pct: 30, ease: 'drift', refDur: 1.2, durRange: [0.6, 2.0], hand: 1.5, dof: 'shallow', weight: 0.02, note: 'panic/gag beats: tilted horizon (8-14 deg), snap zoom' },
  whip_in_ms: { kind: 'whip_in_ms', size: 'MS', angle: 'eye', fov: 72, move: 'push', pct: 60, ease: 'whipIn', refDur: 1.6, durRange: [1.0, 3.0], hand: 1, dof: 'medium', weight: 0.02, note: '36% of moves arrive fast and settle (90% done at 45% of the shot): the shot after a whip' },
  reveal_pan: { kind: 'reveal_pan', size: 'WS', angle: 'eye', fov: 76, move: 'truck', pct: 5, ease: 'lateS', refDur: 2.0, durRange: [1.2, 3.5], hand: 1, dof: 'medium', weight: 0.05, note: 'jar 2.0-2.3 s the camera slides past the jar to reveal the throne; 14% of moves are pans/tilts' },
  locked_hh: { kind: 'locked_hh', size: 'MS', angle: 'eye', fov: 74, move: 'none', pct: 0, ease: 'linear', refDur: 2.0, durRange: [1.0, 4.0], hand: 1.2, dof: 'medium', weight: 0.01, note: '9% of shots are almost locked: only the handheld sway' },
};

export interface PlanOpts {
  /** override the recipe's lens, angle, size, handheld, dof */
  fov?: number;
  angle?: AngleClass;
  size?: ShotSize;
  hand?: number;
  dof?: DofClass | number;
  seed?: number;
  /** side of the subject the camera sits on (degrees of azimuth); default by seed */
  az?: number;
  /** mirror the move direction (orbit / truck / pan) */
  flip?: boolean;
  /** whip transitions at the ends of the shot (the planner passes these when the neighbouring cut is a whip) */
  whipIn?: WhipKind | false;
  whipOut?: WhipKind | false;
  /** focus on this distance (rack-focus targets are set with rackFocus afterwards) */
  focus?: number;
}

export interface PlannedCamera {
  rig: Rig;
  recipe: ShotRecipe;
  duration: number;
  /** apparent growth percent actually used */
  pct: number;
}

/** Ask for a camera by name. The recipe's growth/shrink is rescaled by duration so the apparent speed stays in the measured range
 *  (push rate median 23%/s overall but a slow drift in a 3 s shot is ~10%/s: pct scales with sqrt(dur/refDur), capped to the measured p90). */
export function planShotCamera(kind: ShotKind, subject: Subject, duration: number, o: PlanOpts = {}): PlannedCamera {
  const r = RECIPES[kind];
  const dur = Math.max(0.3, duration);
  const size = o.size ?? r.size, angle = o.angle ?? r.angle, fov = o.fov ?? r.fov;
  const hand = o.hand ?? r.hand, dof = o.dof ?? r.dof, seed = o.seed ?? 1;
  const side = o.flip ? -1 : 1;
  const az = o.az ?? ((seed % 2 === 0 ? 1 : -1) * (8 + (seed * 7) % 17));
  const pct = Math.min(r.pct * 2.2, r.pct * Math.sqrt(dur / r.refDur));
  const common = { dur, ease: r.ease, hand, dof, seed, focus: o.focus };
  let rig: Rig;
  switch (r.move) {
    case 'push': rig = push(subject, size, { ...common, pct, angle, fov, az }); break;
    case 'pull': rig = pull(subject, size, { ...common, pct: Math.min(pct, 60), angle, fov, az }); break;
    case 'orbit': rig = orbit(subject, size, { ...common, deg: 28 * side * Math.min(1.3, dur / r.refDur), az0: az - 14 * side, pct, angle, fov }); break;
    case 'crane': rig = crane(subject, size, { ...common, el0: 38, el1: 6, fov, pct }); break;
    case 'truck': rig = truck(subject, size, { ...common, meters: side * subject.height * 1.4, angle, fov, pct }); break;
    case 'topDown': rig = topDown(subject, { ...common, size, pct, spin: 16 * side, fov }); break;
    case 'snap': {
      const base = push(subject, size, { ...common, pct: 6, angle, fov, az });
      rig = snapZoom(base, dur * 0.35, pct, 0.16);
      if (angle === 'dutch') rig = dutch(rig, (ANGLE.dutch.roll) * side, 0.15);
      break;
    }
    default: rig = push(subject, size, { ...common, pct: 3, angle, fov, az });
  }
  if (o.whipIn || o.whipOut) {
    const k = (o.whipOut || o.whipIn) as WhipKind;
    rig = whip(rig, { kind: k, total: dur, out: !!o.whipOut, in: !!o.whipIn, dir: side });
  }
  return { rig, recipe: r, duration: dur, pct };
}


// ------------------------------------------------------------------------------------------------ mapping from the planner's names
/** planner.ts (agent "pacing") picks a CameraKind and a coarse size ('wide'|'medium'|'close'|'macro'). This maps that pair to one of our recipes, so
 *  planner.RECIPE_ALIAS does not need to be filled: call `planShotCamera(kindFromPlanner(plan.camera, plan.size), subject, plan.dur, {...})` or
 *  `planShotCameraFromPlan(plan, subject)`. Mapping (camera, size): see the table in HANDOFF.md. */
export type PlannerCamera = 'push-in' | 'pull-out' | 'handheld-drift' | 'low-hero-push' | 'orbit' | 'pan-tilt' | 'topdown-drift' | 'macro-slide' | 'snap-zoom';
export type PlannerSize = 'wide' | 'medium' | 'close' | 'macro';
export function kindFromPlanner(camera: PlannerCamera | string, size: PlannerSize | string = 'medium'): ShotKind {
  const sz = size as PlannerSize;
  switch (camera) {
    case 'push-in': return sz === 'wide' ? 'ws_crane_down' : sz === 'close' ? 'cu_push' : sz === 'macro' ? 'insert_macro_push' : 'ms_drift';
    case 'pull-out': return sz === 'wide' ? 'ws_establish_pull' : sz === 'close' ? 'cu_pull' : sz === 'macro' ? 'insert_macro_push' : 'ms_pull_reveal';
    case 'handheld-drift': return sz === 'close' || sz === 'macro' ? 'ots_rack' : 'locked_hh';
    case 'low-hero-push': return 'hero_low_push';
    case 'orbit': return 'ms_orbit';
    case 'pan-tilt': return 'reveal_pan';
    case 'topdown-drift': return sz === 'wide' ? 'topdown_wide' : 'insert_topdown';
    case 'macro-slide': return 'insert_macro_push';
    case 'snap-zoom': return sz === 'macro' || sz === 'close' ? 'ecu_snap' : 'dutch_reaction';
    default: return 'ms_drift';
  }
}
/** A planner ShotPlan (structural type: only the fields used) -> a camera. whip transitions follow the plan's transition into/out of this shot. */
export function planShotCameraFromPlan(plan: { camera: string; size: string; dur: number; index?: number; handheld?: number; transition?: { kind: string } }, subject: Subject, o: PlanOpts = {}): PlannedCamera {
  const kind = kindFromPlanner(plan.camera, plan.size);
  return planShotCamera(kind, subject, plan.dur, { seed: (plan.index ?? 0) + 1, ...o });
}

/** Pick the recipe the measured grammar would use next, from the size of the previous shot (see teardown/camera_spec.md "cut to cut"):
 *  27% keep the size, 35% step one size, 18% jump two or more, plus inserts. `u` in [0,1) is a seeded random number from the caller. */
export function nextKind(prev: ShotKind | null, u: number): ShotKind {
  const ks = Object.keys(RECIPES) as ShotKind[];
  const order: ShotSize[] = ['ECU', 'CU', 'MS', 'MWS', 'FULL', 'WS', 'EWS'];
  const rank = (s: ShotSize) => (s === 'INS' ? -1 : Math.max(0, Math.min(4, order.indexOf(s) < 0 ? 2 : [0, 1, 2, 2, 3, 3, 4][order.indexOf(s)])));
  const pr = prev ? rank(RECIPES[prev].size) : 3;
  const w = ks.map((k) => {
    const rr = RECIPES[k], rk = rank(rr.size);
    let m = rr.weight;
    if (prev && k === prev) m *= 0.15; // never the same recipe twice
    if (rk >= 0 && pr >= 0) {
      const d = Math.abs(rk - pr);
      m *= d === 0 ? 1.0 : d === 1 ? 1.4 : 0.55;
    }
    return m;
  });
  let tot = 0;
  for (const x of w) tot += x;
  let a = u * tot;
  for (let i = 0; i < ks.length; i++) { a -= w[i]; if (a <= 0) return ks[i]; }
  return ks[ks.length - 1];
}

/** The measured shot-length distribution: seconds. Median 1.6, mean 2.2, p10 0.7, p90 4.2 (lognormal fit mu=ln 1.65, sigma=0.66). `u` uniform [0,1). */
export function sampleShotLength(u: number): number {
  const z = Math.sqrt(2) * erfinv(2 * clamp01(u) * 0.998 + 0.001 - 1);
  return Math.max(0.45, Math.min(9, Math.exp(Math.log(1.65) + 0.66 * z)));
}
function erfinv(x: number) {
  const a = 0.147, ln = Math.log(1 - x * x), t = 2 / (Math.PI * a) + ln / 2;
  return Math.sign(x) * Math.sqrt(Math.sqrt(t * t - ln / a) - t);
}
