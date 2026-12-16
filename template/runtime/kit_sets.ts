// Registers the sets of a kit module (src/engine/kit/interiors.ts, exteriors.ts, ...) under "<prefix>.<name>" without knowing its exact API:
// every exported function named buildX / makeX / createX becomes a set builder "<prefix>.x" (x lower-cased first letter).
// The function is called with { seed, density, id } and may return a THREE.Object3D, or an object with a `group` (plus optional
// bounds / slots / focus / update / look / groundY). Whatever is missing is derived from the geometry (Box3 of the group,
// four standing spots across the floor in front of its centre).
import * as THREE from 'three';
import type { SetBuilder, SetInstance } from './types';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export function wrapAnySet(r: unknown): SetInstance {
  const o = (r && typeof r === 'object' ? r : {}) as Record<string, unknown>;
  const group = (r instanceof THREE.Object3D ? r : (o.group ?? o.root ?? o.scene ?? o.object)) as THREE.Object3D;
  if (!(group instanceof THREE.Object3D)) throw new Error('a set builder must return an Object3D or { group: Object3D }');
  group.updateMatrixWorld(true);
  const bounds = o.bounds instanceof THREE.Box3 ? o.bounds : new THREE.Box3().setFromObject(group);
  const size = bounds.getSize(V(0, 0, 0));
  const c = bounds.getCenter(V(0, 0, 0));
  const gy = typeof o.groundY === 'number' ? o.groundY : bounds.min.y;
  const given = (o.slots ?? {}) as Record<string, THREE.Vector3>;
  const sp = Math.min(1.1, size.x / 8);
  const slots = {
    a: given.a ?? V(c.x - 1.5 * sp, gy, c.z),
    b: given.b ?? V(c.x - 0.5 * sp, gy, c.z),
    c: given.c ?? V(c.x + 0.5 * sp, gy, c.z),
    d: given.d ?? V(c.x + 1.5 * sp, gy, c.z),
  };
  return {
    group,
    bounds,
    slots,
    focus: (o.focus as THREE.Vector3) ?? V(c.x, gy + 1.2, c.z),
    update: o.update as SetInstance['update'],
    look: o.look as SetInstance['look'],
    groundY: gy,
  };
}

export function adaptKitSets(prefix: string, mod: Record<string, unknown>): Record<string, SetBuilder> {
  const out: Record<string, SetBuilder> = {};
  for (const [name, fn] of Object.entries(mod)) {
    const m = /^(?:build|make|create)([A-Z]\w*)$/.exec(name);
    if (!m || typeof fn !== 'function') continue;
    const key = `${prefix}.${m[1][0].toLowerCase()}${m[1].slice(1)}`;
    out[key] = (o) => wrapAnySet((fn as (o: unknown) => unknown)(o));
  }
  return out;
}
