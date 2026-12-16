// STUB camera rigs (template/INTERFACES.md): used only while src/engine/kit/camera.ts (agent "camera") is not in the tree.
// Same contract as the real one: makeRig(recipe, subject, duration, seed) -> pure function of local time.
import * as THREE from 'three';
import type { CameraRig, CamState, MakeRig, Subject } from '../runtime/camera_api';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const ease = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
const easeOut = (k: number) => 1 - Math.pow(1 - k, 3);
function noise(t: number, seed: number) {
  // smooth value noise from a few sines (pure function of t)
  return Math.sin(t * 1.7 + seed * 12.9) * 0.5 + Math.sin(t * 3.1 + seed * 4.1) * 0.3 + Math.sin(t * 6.3 + seed * 7.7) * 0.2;
}

// fraction of the frame height the subject should fill, by shot size
const FILL: Record<string, number> = { establishing: 0.16, wide: 0.3, medium: 0.55, close: 0.9, 'extreme-close': 1.5, insert: 1.2 };

function distFor(sub: Subject, fov: number, size: string, scale = 1) {
  const h = Math.max(0.3, sub.height) * scale;
  const fill = FILL[size] ?? 0.5;
  return (h / 2 / Math.tan((fov * Math.PI) / 360)) / fill;
}

/** a camera position on the subject's front side, at an azimuth offset (rad) and height above ground */
function onSphere(sub: Subject, dist: number, az: number, h: number) {
  const f = sub.facing.clone().setY(0).normalize();
  const dir = f.clone().applyAxisAngle(V(0, 1, 0), az);
  const p = sub.center.clone().addScaledVector(dir, dist);
  p.y = sub.groundY + h;
  return p;
}

export const makeRig: MakeRig = (recipe, sub, duration, seed) => {
  const fov0 = recipe.includes('wide') || sub.size === 'wide' || sub.size === 'establishing' ? 50 : recipe.includes('close') || sub.size === 'close' ? 34 : 40;
  const size = recipe.includes('macro') ? 'insert' : sub.size;
  const base = distFor(sub, fov0, size);
  const hand = recipe.includes('handheld') ? 1.6 : 0.7; // handheld amplitude multiplier
  const camY = (k: number) => sub.groundY + sub.height * k;
  const side = seed % 2 ? 1 : -1;
  const mk = (pos: (k: number) => THREE.Vector3, tgt: (k: number) => THREE.Vector3, fov: (k: number) => number, roll = (_k: number) => 0, ap = 0): CameraRig => ({
    at(t): CamState {
      const k = Math.max(0, Math.min(1, duration > 0 ? t / duration : 0));
      const p = pos(k);
      const g = tgt(k);
      const d = p.distanceTo(g);
      // handheld: a slow drift on the aim, in metres at the target scaled by distance
      const a = 0.0035 * hand * d;
      const hh = V(noise(t * 0.9, seed) * a, noise(t * 1.1, seed + 3) * a * 0.8, 0);
      const right = V(1, 0, 0).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 0, -1), g.clone().sub(p).normalize()));
      g.addScaledVector(right, hh.x).addScaledVector(V(0, 1, 0), hh.y);
      return { pos: p, tgt: g, fov: fov(k), roll: roll(k) + noise(t * 0.7, seed + 9) * 0.004 * hand, focus: p.distanceTo(sub.center), aperture: ap };
    },
  });
  const c = sub.center.clone();
  if (recipe === 'static-hold')
    return mk(() => onSphere(sub, base * 0.9, side * 0.25, sub.height * 0.5), () => c, () => fov0, undefined, 0.5);
  if (recipe.startsWith('push-in'))
    return mk((k) => onSphere(sub, base * (1.25 - 0.4 * ease(k)), side * (0.3 - 0.1 * k), sub.height * (0.55 + 0.1 * k)), () => c, (k) => fov0 - 4 * ease(k), undefined, size === 'close' ? 0.6 : 0.25);
  if (recipe === 'dolly-side')
    return mk((k) => onSphere(sub, base * 1.05, side * (-0.7 + 1.4 * ease(k)), sub.height * 0.5), () => c, () => fov0);
  if (recipe === 'orbit-slow')
    return mk((k) => onSphere(sub, base * 1.1, side * (-0.6 + 1.2 * k), sub.height * (0.6 + 0.5 * k)), () => c, () => fov0);
  if (recipe === 'crane-down')
    return mk((k) => onSphere(sub, base * 1.15, side * 0.4, sub.height * (3.2 - 2.4 * easeOut(k))), (k) => V(c.x, c.y - sub.height * 0.15 * (1 - k), c.z), (k) => fov0 + 3 * (1 - k));
  if (recipe === 'low-hero')
    return mk((k) => onSphere(sub, base * (1.0 - 0.1 * k), side * 0.35, 0.18 + 0.1 * k), () => V(c.x, c.y + sub.height * 0.15, c.z), () => fov0 + 6, (k) => side * 0.04 * (1 - k));
  if (recipe === 'top-down')
    return mk((k) => V(c.x + 0.001, sub.groundY + sub.height * (2.4 - 0.3 * k) + base * 0.8, c.z + 0.001), () => c, () => fov0, (k) => side * 0.25 * k);
  if (recipe === 'macro-push')
    return mk((k) => onSphere(sub, base * (0.7 - 0.2 * ease(k)), side * 0.3, sub.height * 0.5), () => c, (k) => fov0 - 6 * ease(k), undefined, 1);
  if (recipe === 'rack-focus' || recipe === 'handheld-close')
    return mk((k) => onSphere(sub, base, side * 0.2, sub.height * 0.55), () => c, () => fov0, undefined, 0.9);
  // default: medium push
  return mk((k) => onSphere(sub, base * (1.15 - 0.2 * ease(k)), side * 0.25, sub.height * 0.55), () => c, () => fov0);
};
export const RECIPE_NAMES = ['static-hold', 'push-in-wide', 'push-in-medium', 'push-in-close', 'dolly-side', 'orbit-slow', 'crane-down', 'low-hero', 'top-down', 'macro-push', 'rack-focus', 'handheld-close'];
