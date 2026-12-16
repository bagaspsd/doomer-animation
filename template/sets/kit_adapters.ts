// Adapters from the kits' own APIs to the template's SetBuilder contract (runtime/types.ts). Written against the kits as delivered in
// round 8; each adapter is self-contained and wrapped so that a changed kit API breaks only that one set name, not the film.
//   interiors_sets.ts   buildBridge/buildCabin/buildEngine/buildOffice(lib?, density, seed) -> SetPiece { room, mood, stand, cams }
//   exteriors.ts        ExteriorKit({atmosphere}) (sky + ocean, world-space, update(t, camera))
import * as THREE from 'three';
import type { LookSpec, SetBuilder, SetInstance } from '../runtime/types';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
type Any = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

function slotsAround(c: THREE.Vector3, gy: number, spacing = 1.05) {
  return { a: V(c.x - 1.5 * spacing, gy, c.z), b: V(c.x - 0.5 * spacing, gy, c.z), c: V(c.x + 0.5 * spacing, gy, c.z), d: V(c.x + 1.5 * spacing, gy, c.z) };
}

/** a kit "Mood" (interiors.ts) -> look fields */
function moodLook(m: Any): Partial<LookSpec> {
  return {
    top: m.clear, hor: m.clear, bot: m.clear,
    hemiSky: m.hemiSky, hemiGround: m.hemiGround, hemi: m.hemi, keyColor: m.keyColor, key: m.key,
    keyDir: [m.keyDir.x, m.keyDir.y, m.keyDir.z], fog: m.fog, fogD: m.fogD, ink: m.ink, bloom: m.bloom, bloomThr: m.bloomThr,
    grade: m.grade, tint: m.tint, sunSize: 0,
  };
}

export function interiorSets(mod: Any): Record<string, SetBuilder> {
  const out: Record<string, SetBuilder> = {};
  for (const name of ['Bridge', 'Cabin', 'Engine', 'Office']) {
    const fn = mod[`build${name}`] as ((lib: unknown, density: number, seed: number) => Any) | undefined;
    if (typeof fn !== 'function') continue;
    out[`interiors.${name.toLowerCase()}`] = (o) => {
      const piece = fn(undefined, o.density, o.seed);
      const room = piece.room as Any;
      const group = room.group as THREE.Group;
      group.updateMatrixWorld(true);
      const stand = (piece.stand as THREE.Vector3).clone();
      return {
        group,
        bounds: new THREE.Box3().setFromObject(group),
        slots: slotsAround(stand, 0),
        focus: stand.clone().add(V(0, 1.2, 0)),
        groundY: 0,
        update: (t) => room.update?.(t),
        look: piece.mood ? moodLook(piece.mood as Any) : undefined,
      } as SetInstance;
    };
  }
  return out;
}

/** exteriors: one shared painted sky + ocean (ExteriorKit) around a small deck for the characters. kit name: exteriors.ocean (atmosphere from story.json set "atmosphere", default dusk) */
export function exteriorSets(mod: Any): Record<string, SetBuilder> {
  const Kit = mod.ExteriorKit as (new (o: Any) => Any) | undefined;
  if (!Kit) return {};
  const make = (atmos: string): SetBuilder => (o) => {
    const kit = new Kit({ atmosphere: atmos });
    const g = new THREE.Group();
    // the kit works in world space: counter the set's offset so its sky/ocean stay centred on the camera
    kit.group.position.copy((o.offset ?? V(0, 0, 0)).clone().negate());
    g.add(kit.group);
    const plank = new THREE.MeshStandardMaterial({ color: '#8a5a2a', roughness: 0.7 });
    for (let i = 0; i < 9; i++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(8, 0.12, 0.62), new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(0.08, 0.45, 0.28 + 0.05 * ((i * 7) % 5) / 5), roughness: 0.7 }));
      m.position.set(0, 0.5, -2.4 + i * 0.6);
      m.castShadow = m.receiveShadow = true;
      g.add(m);
    }
    for (const sx of [-3.6, 3.6]) for (const sz of [-2.4, 2.4]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 1.2, 10), plank);
      p.position.set(sx, 0, sz);
      g.add(p);
    }
    return {
      group: g,
      bounds: new THREE.Box3(V(-4, 0, -3), V(4, 3, 3)),
      slots: slotsAround(V(0, 0.56, 0), 0.56),
      focus: V(0, 1.4, 0),
      groundY: 0.56,
      ownSky: true,
      update: (t, { camera }) => kit.update(t, camera),
    } as SetInstance;
  };
  return { 'exteriors.ocean': make('dusk'), 'exteriors.sunset': make('sunset'), 'exteriors.day': make('day'), 'exteriors.night': make('night'), 'exteriors.storm': make('storm') };
}
