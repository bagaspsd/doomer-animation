// The camera contract of the template. The film asks for a rig by NAME (the planner's `recipe`), for a subject, a duration and a seed,
// and gets back a pure function of local time. src/engine/kit/camera.ts (agent "camera") is wrapped by adaptKitCamera();
// until it exists template/stubs/camera.stub.ts provides the same names.
import * as THREE from 'three';

export interface CamState {
  pos: THREE.Vector3;
  tgt: THREE.Vector3;
  fov: number; // vertical degrees
  roll: number; // radians
  focus: number; // metres to the focus plane
  aperture: number; // 0 = everything sharp
}
export interface CameraRig {
  /** local time 0..duration (seconds since the cut) */
  at(t: number): CamState;
}
export interface Subject {
  center: THREE.Vector3; // what the camera looks at (a character's chest, a prop)
  height: number; // its height in metres
  radius: number; // a sphere around it that must stay in frame
  facing: THREE.Vector3; // unit vector the subject faces (the camera likes to be in front)
  bounds: THREE.Box3; // the whole set
  size: string; // plan shot size: wide | medium | close | insert ...
  groundY: number;
  aspect: number; // width / height of the frame (9/16)
}
export type MakeRig = (recipe: string, subject: Subject, duration: number, seed: number) => CameraRig;

const isFn = (x: unknown): x is (...a: never[]) => unknown => typeof x === 'function';

/**
 * Planner camera names (src/engine/kit/planner.ts CameraKind) + plan size -> the camera kit's ShotKind (src/engine/kit/camera.ts RECIPES).
 * The planner's RECIPE_ALIAS is meant for this; we keep the table here so the two agents' modules stay untouched.
 */
const KIND: Record<string, Record<string, string>> = {
  'push-in': { wide: 'ws_crane_down', medium: 'ms_drift', close: 'cu_push', macro: 'insert_macro_push' },
  'pull-out': { wide: 'ws_establish_pull', medium: 'ms_pull_reveal', close: 'cu_pull', macro: 'insert_macro_push' },
  'handheld-drift': { wide: 'reveal_pan', medium: 'locked_hh', close: 'locked_hh', macro: 'locked_hh' },
  'low-hero-push': { '*': 'hero_low_push' },
  orbit: { '*': 'ms_orbit' },
  'pan-tilt': { '*': 'reveal_pan' },
  'topdown-drift': { wide: 'topdown_wide', '*': 'insert_topdown' },
  'macro-slide': { '*': 'insert_macro_push' },
  'snap-zoom': { medium: 'whip_in_ms', close: 'dutch_reaction', macro: 'ecu_snap', '*': 'dutch_reaction' },
  // the template's own stub names
  'static-hold': { '*': 'locked_hh' },
  'dolly-side': { '*': 'ms_orbit' },
  'orbit-slow': { '*': 'ms_orbit' },
  'crane-down': { wide: 'ws_crane_down', '*': 'ws_crane_down' },
  'low-hero': { '*': 'hero_low_push' },
  'top-down': { '*': 'insert_topdown' },
  'rack-focus': { '*': 'ots_rack' },
  'handheld-close': { '*': 'cu_push' },
};
export function resolveKind(recipe: string, size: string, known?: Record<string, unknown>): string | null {
  if (known && recipe in known) return recipe; // already a camera kit ShotKind
  const base = recipe.replace(/-(wide|medium|close|macro)$/, '');
  const sz = size === 'insert' || size === 'extreme-close' ? (size === 'insert' ? 'macro' : 'close') : size === 'establishing' ? 'wide' : size;
  const row = KIND[base] ?? KIND[recipe];
  if (!row) return null;
  const k = row[sz] ?? row['*'] ?? Object.values(row)[0];
  return known && !(k in known) ? null : k;
}

/**
 * Wrap the real camera module (src/engine/kit/camera.ts): planShotCamera(kind, subject{pos,height,facing(yaw),head,headY}, duration, {seed})
 * -> { rig: (t) => CamState }. Older/other shapes are tolerated: a plain function of t, or an object with at/sample/eval/cam.
 * Anything that cannot be resolved (unknown recipe name, a throw) falls back to the stub rigs, so a film never fails on a camera name.
 */
export function adaptKitCamera(mod: Record<string, unknown>, fallback: MakeRig): MakeRig {
  const fn = (mod.planShotCamera ?? mod.makeRig ?? mod.shotCamera) as ((...a: unknown[]) => unknown) | undefined;
  if (!isFn(fn)) return fallback;
  const RECIPES = mod.RECIPES as Record<string, unknown> | undefined;
  return (recipe, subject, duration, seed) => {
    const kind = resolveKind(recipe, subject.size, RECIPES) ?? recipe;
    const h = Math.max(0.3, subject.height);
    const yaw = Math.atan2(subject.facing.x, subject.facing.z);
    const kitSubject = { pos: new THREE.Vector3(subject.center.x, subject.groundY, subject.center.z), height: h, facing: yaw, head: h * 0.33, headY: 0.78 };
    let rig: unknown;
    try {
      rig = (fn as (...a: unknown[]) => unknown)(kind, kitSubject, duration, { seed });
    } catch {
      return fallback(recipe, subject, duration, seed);
    }
    const r = (rig as { rig?: unknown })?.rig ?? rig;
    const f: ((t: number) => Record<string, unknown>) | undefined = isFn(r) ? (r as (t: number) => Record<string, unknown>) : (['at', 'sample', 'eval', 'cam'].map((k) => (r as Record<string, unknown>)?.[k]).find(isFn) as ((t: number) => Record<string, unknown>) | undefined)?.bind(r);
    if (!f) return fallback(recipe, subject, duration, seed);
    return {
      at(t) {
        const c = f(Math.max(0, Math.min(duration, t)));
        const v = (x: unknown, d: THREE.Vector3) => (x instanceof THREE.Vector3 ? x.clone() : Array.isArray(x) ? new THREE.Vector3(x[0], x[1], x[2]) : x && typeof x === 'object' && 'x' in (x as object) ? new THREE.Vector3((x as THREE.Vector3).x, (x as THREE.Vector3).y, (x as THREE.Vector3).z) : d.clone());
        const pos = v(c.pos ?? c.position, subject.center);
        const tgt = v(c.tgt ?? c.target ?? c.lookAt, subject.center);
        return { pos, tgt, fov: (c.fov as number) ?? 40, roll: (c.roll as number) ?? 0, focus: (c.focus as number) ?? (c.focusDistance as number) ?? pos.distanceTo(tgt), aperture: (c.aperture as number) ?? 0 };
      },
    };
  };
}
