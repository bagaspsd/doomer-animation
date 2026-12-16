// Demo / evidence engine for src/engine/kit/exteriors.ts: a list of shots (sky, sea, ice, land, castle, underwater ...), each a pure
// function of t, rendered through the real Core. Registered as the composition "ExtDemo" (see HANDOFF for the one line in films/index.ts).
import * as THREE from 'three';
import { Core, DEFAULT_GRADE, Grade } from '../../engine/core';
import { BirdFlock, Castle, ExtEnv, FarCastle, FarRanges, fogPuffs, IceField, Iceberg, LightShafts, Motes, Ocean, PaintedSky, PuffField, Terrain, Underwater, buildTown, cumulusPuffs, scatter } from '../../engine/kit/exteriors';
import { StumbleActor } from '../../engine/stumble';
import { buildShip } from './ship';
import type { FilmDef, FilmEngine } from '../../types';

interface Cam { pos: THREE.Vector3; tgt: THREE.Vector3; fov: number }
export interface DemoShot {
  id: string;
  dur: number;
  atmos: string;
  cam: (u: number, t: number) => Cam;
  show?: string[];
  ink?: number; bloom?: number; bloomThr?: number;
  grade?: Partial<Grade>;
  aperture?: number;
  heading?: number;
  chars?: { who: string; x: number; y: number; z: number; flip?: boolean; face?: string }[];
}
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export const SHOTS: DemoShot[] = [
  // 0 jar 0:28 castle gate by day
  { id: 'castle gate day', dur: 4, atmos: 'day', show: ['land', 'castle'], cam: (u) => ({ pos: V(1.5, 1.5, 22 - 3 * u), tgt: V(0, 6.5, -30), fov: 50 }), chars: [{ who: 'fabio', x: -3.2, y: 0, z: 14 }, { who: 'crew', x: 3.4, y: 0, z: 10.5, flip: true }] },
  // 1 jar 0:30 sunset hill, big sun, rays, cart road
  { id: 'sunset hill', dur: 4, atmos: 'sunset', heading: 124, show: ['land'], cam: (u) => ({ pos: V(-14 + 3 * u, 3.3, 10), tgt: V(4, 5.5, -20), fov: 46 }), chars: [{ who: 'lookout', x: -4, y: 2.2, z: -3.5 }] },
  // 2 jar 0:34 night garden, moon, far castle, fog, fireflies
  { id: 'night garden', dur: 4, atmos: 'night', heading: 180, show: ['land', 'fog', 'flies', 'farcastle'], cam: (u) => ({ pos: V(-6, 1.7, 12 - 2 * u), tgt: V(-1, 3.2, -4), fov: 50 }), chars: [{ who: 'boss', x: -2, y: 0, z: 2 }] },
  // 3 liner head-on at dusk, wake, bergs far
  { id: 'liner dusk wake', dur: 4, atmos: 'dusk', show: ['sea', 'berg', 'ship', 'cumulus'], cam: (u) => ({ pos: V(-17 - 2 * u, 4.2, 20), tgt: V(0, 5, 40), fov: 46 }) },
  // 4 berg night close, calving
  { id: 'berg night', dur: 4, atmos: 'night', show: ['sea', 'berg'], cam: (u) => ({ pos: V(-4, 2.4, 18), tgt: V(12, 5, 60), fov: 52 }) },
  // 5 berg sunset
  { id: 'berg sunset', dur: 4, atmos: 'sunset', show: ['sea', 'berg'], cam: (u) => ({ pos: V(-18, 4, 30), tgt: V(10, 5, 60), fov: 50 }) },
  // 6 underwater
  { id: 'underwater', dur: 4, atmos: 'underwater', show: ['under'], cam: (u) => ({ pos: V(3000 + 2 * u, -5, 6), tgt: V(3000 + 8, -7.5, 40), fov: 56 }), bloom: 0.3 },
  // 7 lake golden hour with trees
  { id: 'lake golden', dur: 4, atmos: 'golden', show: ['lake', 'shore', 'birds'], cam: (u) => ({ pos: V(-6, 1.3, 14), tgt: V(8, 3, -30), fov: 48 }), chars: [{ who: 'fabio', x: 4.6, y: 0.5, z: -2.5 }] },
  // 8 pool tropic
  { id: 'pool tropic', dur: 4, atmos: 'tropic', show: ['pool'], cam: (u) => ({ pos: V(0, 3.0, 0), tgt: V(1, 0, 9), fov: 55 }) },
  // 9 pink moon sea
  { id: 'sea pink moon', dur: 4, atmos: 'pinkMoon', show: ['sea', 'birds'], cam: (u) => ({ pos: V(0, 1.6, 0), tgt: V(3, 2.4, 10), fov: 55 }) },
  // 10 storm sea
  { id: 'storm sea', dur: 4, atmos: 'storm', show: ['sea', 'berg'], cam: (u) => ({ pos: V(-8, 2.6, 4), tgt: V(8, 4, 60), fov: 52 }) },
  // 11 sky studies
  { id: 'sky sunrise', dur: 4, atmos: 'sunrise', show: ['sea', 'ship'], cam: (u) => ({ pos: V(-22, 3, 8), tgt: V(0, 5, 40), fov: 52 }) },
];

const show0 = (s: DemoShot) => new Set(s.show ?? []);
export class DemoEngine implements FilmEngine {
  core: Core;
  scene = new THREE.Scene();
  env = new ExtEnv('dusk');
  sky: PaintedSky;
  hemi = new THREE.HemisphereLight();
  key = new THREE.DirectionalLight('#ffffff', 1);
  fog = new THREE.FogExp2('#000000', 0.003);
  starts: number[] = [];
  total = 0;
  ocean: Ocean; lake: Ocean; pool: Ocean;
  berg: Iceberg; field: IceField;
  G: Record<string, THREE.Object3D> = {};
  terrain: Terrain; shore: Terrain;
  under: Underwater;
  cast: Record<string, StumbleActor> = {};
  ship = buildShip();
  ranges: FarRanges;
  shipRoot!: THREE.Group;

  static async create(canvas: HTMLCanvasElement, o: { width: number; height: number; scale: number }) {
    return new DemoEngine(canvas, o);
  }
  constructor(canvas: HTMLCanvasElement, o: { width: number; height: number; scale: number }) {
    this.core = new Core(canvas, o);
    const s = this.scene;
    s.fog = this.fog;
    this.sky = new PaintedSky(this.env);
    s.add(this.hemi, this.key, this.key.target, this.sky.mesh);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(2048, 2048);
    this.key.shadow.bias = -0.0004;
    this.key.shadow.normalBias = 0.03;
    const grp = (k: string, ...o: THREE.Object3D[]) => { const g = new THREE.Group(); g.add(...o); s.add(g); this.G[k] = g; return g; };
    // sea
    this.ocean = new Ocean(this.env, { reflection: true, seeThrough: 0.45 });
    this.berg = new Iceberg(this.env, { size: [14, 11, 12], seed: 4, calving: [{ t0: 1.2, x: 8, z: -6, size: 1.6, seed: 2 }, { t0: 1.9, x: -9, z: -6, size: 1.1, seed: 5 }] });
    this.berg.group.position.set(14, 0, 60);
    this.berg.attachOcean(this.ocean);
    this.field = new IceField(this.env, this.ocean, 26, { cx: 8, cz: 50, rx: 60, rz: 40 }, 3, [0.5, 2.2], { x: 14, z: 60, r: 24 });
    const shipRoot = new THREE.Group(); shipRoot.add(this.ship.group); this.shipRoot = shipRoot;
    const cum = new PuffField(this.env, { puffs: [...cumulusPuffs(-60, 38, 220, 22, 22, 1), ...cumulusPuffs(80, 30, 260, 26, 26, 2), ...cumulusPuffs(10, 55, 300, 30, 30, 3)], mode: 'cloud', lit: '#ffe9d4', shade: '#8a7ab8', alpha: 0.95, wind: [0.3, 0], wrap: [900, 900], nearFade: 30, seed: 3 });
    grp('sea', this.ocean.group);
    grp('berg', this.berg.group, this.field.group);
    grp('ship', shipRoot);
    grp('cumulus', cum.mesh);
    // lake / pool
    this.lake = new Ocean(this.env, { reflection: true, height: 0.12, wavelength: 6, choppy: 0.1, glitter: 1, foam: 0, ripples: 1.2, radius: 400, seed: 9 });
    this.pool = new Ocean(this.env, { reflection: false, height: 0.10, wavelength: 3.2, choppy: 0.05, glitter: 0.8, foam: 0, ripples: 1.5, radius: 200, caustics: 0.55, seed: 11 });
    grp('lake', this.lake.group);
    grp('pool', this.pool.group);
    // land (castle / hill / garden / shore)
    const road = (x: number, z: number) => { const d = Math.abs(x - 1.5 * Math.sin(z * 0.04)); return d < 3.4 ? 1 - d / 3.4 : 0; };
    const hills = (x: number, z: number) => 2.2 * Math.sin(x * 0.045 + 1) * Math.cos(z * 0.035) + 6 * ss(-10, -90, z) + 0.05 * x * ss(-10, 20, z) * (x > 0 ? 1 : 0);
    this.terrain = new Terrain(this.env, { size: 260, seg: 220, seed: 5, shape: hills, road, center: [0, -40], tile: 5 });
    const land = grp('land', this.terrain.mesh);
    const castle = new Castle(this.env, { banner: '#b3262c' });
    castle.group.position.set(0, this.terrain.heightAt(0, -30) , -30);
    grp('castle', castle.group);
    const town = buildTown(this.env, { seed: 4, count: 26, area: { cx: 0, cz: -48, rx: 40, rz: 14 }, terrain: this.terrain, gap: 9, keepOut: (x: number, z: number) => Math.abs(x) < 6 } as never);
    land.add(town.group);
    const flags = { x: 0 };
    void flags;
    const trees = scatter(this.env, this.terrain, { kind: 'tree', count: 90, area: { cx: 0, cz: -10, rx: 70, rz: 50 }, seed: 2, palette: ['#6fb23a', '#4f9a3a', '#86c242', '#3f8a46'], scale: [0.9, 1.6], where: (x, z) => road(x, z) < 0.01 && Math.abs(x) > 8 && z > -26 && Math.hypot(x + 14, z - 10) > 9 && Math.hypot(x + 6, z - 12) > 7 });
    const pines = scatter(this.env, this.terrain, { kind: 'pine', count: 50, area: { cx: 0, cz: -30, rx: 90, rz: 60 }, seed: 6, palette: ['#2f7a4a', '#3a8a52', '#26683e'], scale: [1.0, 1.9], where: (x, z) => Math.abs(x) > 24 });
    const tufts = scatter(this.env, this.terrain, { kind: 'tuft', count: 2400, area: { cx: 0, cz: -10, rx: 40, rz: 45 }, seed: 8, palette: ['#7ec24a', '#5fa83a', '#a0d050'], scale: [0.7, 1.6], where: (x, z) => road(x, z) < 0.05 });
    const flowers = scatter(this.env, this.terrain, { kind: 'flower', count: 260, area: { cx: 0, cz: 0, rx: 30, rz: 30 }, seed: 9, palette: ['#ff6a8a', '#ffd23a', '#ffffff', '#c06aff'], scale: [0.8, 1.5], where: (x, z) => road(x, z) < 0.05 });
    const bushes = scatter(this.env, this.terrain, { kind: 'bush', count: 60, area: { cx: 0, cz: -5, rx: 40, rz: 30 }, seed: 10, palette: ['#4a9a3a', '#6fb23a', '#3a7a3a'], scale: [0.8, 1.4], where: (x, z) => road(x, z) < 0.01 && Math.abs(x) > 6 });
    const rocks = scatter(this.env, this.terrain, { kind: 'rock', count: 25, area: { cx: 0, cz: -10, rx: 50, rz: 30 }, seed: 12, palette: ['#9a948a', '#8a8478'], scale: [0.6, 1.5], where: (x, z) => road(x, z) < 0.01 });
    land.add(trees, pines, tufts, flowers, bushes, rocks);
    const birds = new BirdFlock(this.env, { count: 14, center: V(10, 22, -30), radius: 24, speed: 0.12, size: 0.9, spread: 9, color: '#2a1a30' });
    grp('birds', birds.mesh);
    this.ranges = new FarRanges(this.env, [
      { radius: 520, height: 110, color: '#6a5a88', haze: 0.55, seed: 3, freq: 5, snow: 0.7 },
      { radius: 470, height: 60, color: '#58507a', haze: 0.42, seed: 7, freq: 7, snow: 0.2 },
      { radius: 420, height: 34, color: '#3f5a5a', haze: 0.30, seed: 11, freq: 9, trees: 0.9 },
    ]);
    grp('ranges', this.ranges.group);
    const fogP = new PuffField(this.env, { puffs: [...fogPuffs(0, 0.4, -10, 80, 60, 40, [6, 12], 3)], mode: 'fog', lit: '#8aa0ff', shade: '#4a5ac0', alpha: 0.16, wind: [0.5, 0.1], wrap: [90, 70], nearFade: 4, seed: 5 });
    grp('fog', fogP.mesh);
    const flies = new Motes(this.env, { count: 90, box: [30, 6, 30], vel: [0.02, 0.05, 0.01], size: 5, color: '#e8ff7a', alpha: 0.95, blink: 1.4, seed: 4, wobble: 0.8 });
    grp('flies', flies.points);
    const far = new FarCastle(this.env, { seed: 2, width: 70, height: 28 });
    far.group.position.set(-70, 0, -240); far.group.rotation.y = 0.5;
    grp('farcastle', far.group);
    // shore for the lake: a bank with trees on the left and far side
    this.shore = new Terrain(this.env, { size: 300, seg: 140, seed: 14, shape: (x: number, z: number) => -3 + 5 * ss(-20, -50, z) + 4 * ss(14, 30, x) + 3.4 * ss(-12, -34, x) * 0 - 0.6, center: [0, -60], tile: 6, colors: { grassA: '#8cc24a', grassB: '#4a8a3a', dirt: '#c8a574', rock: '#8a8478' } });
    const shore = grp('shore', this.shore.mesh);
    shore.add(
      scatter(this.env, this.shore, { kind: 'tree', count: 80, area: { cx: 0, cz: -70, rx: 120, rz: 30 }, seed: 21, palette: ['#5aa03a', '#3f8a3a', '#7ab83a'], scale: [1.4, 2.6], where: (x, z, y) => y > 0.4 }),
      scatter(this.env, this.shore, { kind: 'tuft', count: 1500, area: { cx: 6, cz: -10, rx: 30, rz: 30 }, seed: 22, palette: ['#7ec24a', '#5fa83a'], scale: [0.8, 1.5], where: (x, z, y) => y > -0.1 }),
    );
    this.under = new Underwater(this.env, { seed: 2, depth: 14 });
    this.under.group.position.set(3000, 0, 0);
    grp('under', this.under.group);
    for (const w of ['fabio', 'lookout', 'crew', 'boss']) { const a = new StumbleActor(w as never, 1.9); s.add(a.mesh, a.blob); a.hide(); this.cast[w] = a; }
    let a = 0;
    for (const sh of SHOTS) { this.starts.push(a); a += sh.dur; }
    this.total = a;
    this.core.collect(s);
    this.ranges.group.visible = true;
  }
  shotStart(i: number) { return this.starts[i]; }
  shotIndex(t: number) {
    let k = 0;
    for (let i = 0; i < SHOTS.length; i++) if (t >= this.starts[i]) k = i;
    return k;
  }
  frame(t: number) {
    const i = this.shotIndex(t);
    const sh = SHOTS[i];
    const u = (t - this.starts[i]) / sh.dur;
    const cam = sh.cam(u, t);
    if (show0(sh).has('land')) { const gy = this.terrain.heightAt(cam.pos.x, cam.pos.z) + 1.5; if (cam.pos.y < gy) cam.pos.y = gy; }
    const show = new Set(sh.show ?? []);
    if (show.has('land') || show.has('shore') || show.has('sea') || show.has('lake') || show.has('pool')) show.add('ranges');
    if (show.has('pool') || show.has('under')) show.delete('ranges');
    const dbg = (typeof location !== 'undefined' ? new URLSearchParams(location.search).get('hide') : null)?.split(',') ?? [];
    for (const k of Object.keys(this.G)) this.G[k].visible = show.has(k) && !dbg.includes(k);
    const hc = (typeof location !== 'undefined' ? new URLSearchParams(location.search).get('hc') : null);
    if (hc !== null) this.G.land.children.forEach((c, i) => (c.visible = !hc.split(',').includes(String(i))));
    const q = this.core.camera;
    q.fov = cam.fov; q.updateProjectionMatrix(); q.position.copy(cam.pos); q.up.set(0, 1, 0); q.lookAt(cam.tgt); q.updateMatrixWorld();
    this.env.set(sh.atmos);
    if (sh.heading) this.env.setHeading(sh.heading);
    this.env.update(t, q);
    this.env.applyLights(this.hemi, this.key, cam.tgt.clone().setY(0), 40);
    this.env.applyFog(this.fog);
    this.fog.density = show.has('under') ? 0.012 : this.fog.density * 0.5;
    this.sky.update(q);
    this.ranges.update(q);
    this.G.sea.visible && this.seaFrame(t, q, show);
    if (show.has('lake')) { this.lake.update(t, q); this.lake.renderReflection(this.core.renderer, this.scene, q); }
    if (show.has('pool')) { this.pool.update(t, q); }
    if (show.has('under')) this.under.update(q);
    // characters
    for (const a of Object.values(this.cast)) a.hide();
    for (const c of sh.chars ?? []) {
      const a = this.cast[c.who];
      const gy = show.has('land') ? this.terrain.heightAt(c.x, c.z) : show.has('shore') ? this.shore.heightAt(c.x, c.z) : 0;
      a.place(c.x, c.y + gy, c.z, q, !!c.flip);
      a.draw({ face: (c.face as never) ?? 'pill', arms: 'down', bob: 3 * Math.sin(t * 2 + c.x) });
    }
    this.core.begin();
    this.scene.updateMatrixWorld();
    this.core.view(this.scene, 1, { clear: this.env.horizonColour(), ink: sh.ink ?? 0.5, inkFar: 90, bloom: sh.bloom ?? 0.2, bloomThreshold: sh.bloomThr ?? 0.95, focus: cam.pos.distanceTo(cam.tgt), aperture: sh.aperture ?? 0 });
    const g: Grade = { ...DEFAULT_GRADE, ...this.env.gradeFor(), ...(sh.grade ?? {}) };
    this.core.finish(g);
  }
  private seaFrame(t: number, q: THREE.PerspectiveCamera, show: Set<string>) {
    this.berg.update(t);
    this.field.update(t);
    const oc = this.ocean;
    oc.rings.length = 0; oc.shelves.length = 0; oc.wakes.length = 0;
    if (show.has('berg')) { oc.rings.push(this.berg.foamRing(), ...this.berg.splashRings(t)); oc.shelves.push(this.berg.shelf()); }
    if (show.has('ship')) {
      const sr = this.shipRoot;
      const x = 0, z = 40;
      const p = oc.floatPose(x, z, t, 0, 1, 36, 5.4);
      sr.position.set(x, p.y, z); sr.rotation.set(-p.pitch, 0, p.roll, 'YXZ');
      oc.wakes.push({ x, z: z + 16, dx: 0, dz: 1, len: 70, beam: 2.7, strength: 1 });
    }
    oc.update(t, q);
    oc.renderReflection(this.core.renderer, this.scene, q);
  }
  dispose() { this.core.dispose(); }
}

export const extDemo: FilmDef = {
  id: 'ExtDemo',
  duration: 60,
  words: [],
  create: async (canvas, o) => DemoEngine.create(canvas, o),
};
