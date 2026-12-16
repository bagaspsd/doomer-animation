// StoryFilm: a FilmEngine that draws any time t of a story from its plan. Everything is a pure function of t:
//   shot = plan.shots[t]; set = the shot's set (built once, hidden unless current); camera = rig(recipe, subject)(t - shot.a);
//   characters = the shot's cast on the set's slots, posed by the acting function; look = story/set look; then Core.
// Generated films (src/films/<id>/film.ts) construct it with their registries; see template/film/*.tmpl.
import * as THREE from 'three';
import { Core, DEFAULT_GRADE, Grade } from '../../src/engine/core';
import { StumbleActor } from '../../src/engine/stumble';
import { SPECS, StumblePose, StumbleSpec } from '../../src/engine/stumbledraw';
import { drawWojak, wojakSpec } from '../../src/engine/wojakdraw';
import { makeSky } from '../../src/films/titanic/kit';
import { noise1 } from '../../src/engine/util';
import { registerCatalogCostumes } from './costumes';
import type { FilmEngine } from '../../src/types';
import { ActCtx, ActingFn, defaultActing } from './acting';
import type { CameraRig, MakeRig, Subject } from './camera_api';
import type { CastMember, LookSpec, PlanShot, ResolvedStory, SetBuilder, SetInstance } from './types';

export interface StoryDeps {
  resolved: ResolvedStory;
  shots: PlanShot[];
  /** kit name (story.json sets[].kit) -> builder */
  sets: Record<string, SetBuilder>;
  looks: Record<string, LookSpec>;
  makeRig: MakeRig;
  acting?: ActingFn;
  /** called after all sets and characters exist, before Core collects the scene: add extra objects here */
  onBuilt?: (f: StoryFilm) => void;
  /** called every frame before drawing: per-frame hooks (vfx, hud state) */
  onFrame?: (f: StoryFilm, t: number, shot: PlanShot) => void;
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const SPACING = 1000; // each set lives 1000 m from the others so lights and fog never mix

export class StoryFilm implements FilmEngine {
  readonly core: Core;
  readonly scene = new THREE.Scene();
  readonly sky = makeSky();
  readonly hemi = new THREE.HemisphereLight();
  readonly key = new THREE.DirectionalLight('#ffffff', 1);
  readonly fog = new THREE.FogExp2('#000000', 0.01);
  readonly sets = new Map<string, { inst: SetInstance; offset: THREE.Vector3; look: LookSpec }>();
  readonly cast = new Map<string, { member: CastMember; actor: StumbleActor; index: number }>();
  private rigs = new Map<string, CameraRig>();
  private placed = new Set<string>();
  private words: { s: number; e: number }[];

  static create(canvas: HTMLCanvasElement, o: { width: number; height: number; scale: number }, deps: StoryDeps) {
    return new StoryFilm(canvas, o, deps);
  }

  private constructor(canvas: HTMLCanvasElement, o: { width: number; height: number; scale: number }, private d: StoryDeps) {
    this.core = new Core(canvas, o);
    const s = this.scene;
    s.fog = this.fog;
    s.add(this.hemi, this.key, this.key.target, this.sky.mesh);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(2048, 2048);
    this.key.shadow.bias = -0.0004;
    this.key.shadow.normalBias = 0.03;
    this.key.shadow.camera.near = 1;
    this.key.shadow.camera.far = 220;
    this.words = d.resolved.words;
    // sets: only the ones the plan uses
    const used = [...new Set(d.shots.map((x) => x.set))];
    used.forEach((id, i) => {
      const def = d.resolved.sets.find((x) => x.id === id);
      if (!def) throw new Error(`plan uses set "${id}" which is not in story.json sets`);
      const builder = d.sets[def.kit];
      if (!builder) throw new Error(`set "${id}": no builder registered for kit "${def.kit}" (registered: ${Object.keys(d.sets).join(', ')}) - add it to src/films/${d.resolved.film}/sets.ts`);
      const offset = V(SPACING * (i + 1), 0, 0);
      const inst = builder({ id, seed: def.seed ?? 1 + i, density: def.density ?? 0.7, offset: offset.clone() });
      inst.group.position.add(offset);
      s.add(inst.group);
      const lk = this.resolveLook(def.look ?? d.resolved.look);
      this.sets.set(id, { inst, offset, look: { ...lk, ...(inst.look ?? {}) } as LookSpec });
    });
    // characters
    d.resolved.cast.forEach((m, index) => {
      let actor: StumbleActor;
      if (m.kind) {
        // cast.json version 2 (CHARACTERS.md): White Wojak ("wojak") or Gray NPC ("npc") drawn by the traced rig.
        // costume: a catalog/registered id, or { base, ...overrides }. `historical` and the rest of the entry ride along in spec.cast
        // for the rig (pose_adapter) to read: it layers beards/hair/hats/outfits on the NPC head and costume layers on the body.
        registerCatalogCostumes();
        const c = m.costume;
        // 'none' = bare
        const baseKey = typeof c === 'string' ? c : (c?.base as string | undefined);
        const baseSpec: StumbleSpec | undefined = baseKey && baseKey !== 'none' ? SPECS[baseKey] : undefined;
        if (baseKey && baseKey !== 'none' && !baseSpec) throw new Error(`character "${m.id}": costume "${baseKey}" is not registered (registerOutfit / the film's costumes.ts / the costume catalog)`);
        const { base: _b, ...over } = (typeof c === 'object' && c ? c : {}) as Record<string, unknown>;
        const spec = wojakSpec({ ...(baseSpec ?? SPECS.fabio), ...over } as StumbleSpec, m.kind);
        (spec as unknown as { cast: CastMember }).cast = m;
        actor = new StumbleActor(spec, m.height ?? 1.8, { res: m.role === 'host' || m.role === 'lead' ? 3 : 2, drawer: drawWojak });
      } else {
        let outfit = m.outfit;
        if (m.costume) {
          // version 1 (Stumble cast): base outfit + overrides, registered under its own id
          const base = SPECS[((m.costume as Record<string, unknown>).base as keyof typeof SPECS) ?? m.outfit ?? 'fabio'];
          (SPECS as Record<string, unknown>)[m.id] = { ...base, ...(m.costume as Record<string, unknown>) };
          outfit = m.id as never;
        }
        actor = new StumbleActor(outfit as never, m.height ?? 1.9);
      }
      s.add(actor.mesh, actor.blob);
      actor.hide();
      this.cast.set(m.id, { member: m, actor, index });
    });
    d.onBuilt?.(this);
    this.core.collect(s);
  }

  private resolveLook(l: string | LookSpec): LookSpec {
    if (typeof l !== 'string') return l;
    const k = this.d.looks[l];
    if (!k) throw new Error(`unknown look "${l}" (template/looks/presets.json: ${Object.keys(this.d.looks).join(', ')})`);
    return k;
  }

  shotAt(t: number) {
    const sh = this.d.shots;
    for (let i = sh.length - 1; i >= 0; i--) if (t >= sh[i].a) return sh[i];
    return sh[0];
  }

  /** where the n characters of a shot stand: the set's slots a..d, centred for 1-3 characters */
  private stand(set: SetInstance, n: number): THREE.Vector3[] {
    const { a, b, c, d } = set.slots;
    const mid = b.clone().lerp(c, 0.5);
    if (n <= 1) return [mid];
    if (n === 2) return [b, c];
    if (n === 3) return [a, mid, d];
    return [a, b, c, d];
  }

  private subjectOf(shot: PlanShot, set: { inst: SetInstance; offset: THREE.Vector3 }): Subject {
    const pos = this.stand(set.inst, shot.cast.length);
    const m = shot.cast[0] ? this.cast.get(shot.cast[0])?.member : undefined;
    const h = (m?.height ?? 1.9) * (shot.cast.length ? 1 : 0.7);
    const center = shot.cast.length ? pos.reduce((acc, p) => acc.add(p), V(0, 0, 0)).multiplyScalar(1 / pos.length).add(V(0, h * 0.55, 0)) : set.inst.focus.clone();
    const spread = pos.length > 1 ? pos[0].distanceTo(pos[pos.length - 1]) : 0;
    const wide = shot.size === 'wide' || shot.size === 'establishing';
    return {
      center: center.add(set.offset),
      height: wide ? Math.max(h, 2.4) + spread * 0.5 : h + spread * 0.35,
      radius: h + spread / 2,
      facing: V(0, 0, 1),
      bounds: set.inst.bounds.clone().translate(set.offset),
      size: shot.size,
      groundY: (set.inst.groundY ?? 0) + set.offset.y,
      aspect: 9 / 16,
    };
  }

  frame(t: number, _fps: number, _quality: number) {
    const shot = this.shotAt(t);
    this.placed.clear();
    const set = this.sets.get(shot.set)!;
    for (const [id, s] of this.sets) s.inst.group.visible = id === shot.set;
    // camera
    let rig = this.rigs.get(shot.id);
    if (!rig) {
      rig = this.d.makeRig(shot.recipe, this.subjectOf(shot, set), Math.max(0.1, shot.b - shot.a), shot.seed);
      this.rigs.set(shot.id, rig);
    }
    const cam = rig.at(t - shot.a);
    const c = this.core.camera;
    c.position.copy(cam.pos);
    c.fov = cam.fov;
    c.updateProjectionMatrix();
    c.up.set(0, 1, 0);
    c.lookAt(cam.tgt);
    if (cam.roll) c.rotateZ(cam.roll);
    // set + characters
    set.inst.update?.(t, { camPos: cam.pos.clone().sub(set.offset), camera: c });
    this.sky.mesh.visible = !set.inst.ownSky;
    const stands = this.stand(set.inst, shot.cast.length);
    const wi = this.words.findIndex((w) => t >= w.s && t < w.e);
    const w = wi >= 0 ? this.words[wi] : undefined;
    shot.cast.forEach((id, i) => {
      const e = this.cast.get(id);
      if (!e) return;
      const p = stands[i].clone().add(set.offset);
      const ctx: ActCtx = { t, local: t - shot.a, shot, mood: shot.mood ?? 'calm', speaking: !!w && (shot.speaker ? shot.speaker === id : i === 0), wordPhase: w ? (t - w.s) / Math.max(0.05, w.e - w.s) : -1, slot: i, count: shot.cast.length, word: undefined, index: e.index };
      const pose = (this.d.acting ?? defaultActing)(e.member, ctx);
      e.actor.place(p.x, p.y, p.z, c, shot.cast.length > 1 && i >= shot.cast.length / 2);
      e.actor.draw(pose);
      this.placed.add(id);
    });
    for (const [id, e] of this.cast) if (!this.placed.has(id)) e.actor.hide();
    this.d.onFrame?.(this, t, shot);
    // look
    const look = set.look;
    this.applyLook(look, cam.tgt);
    this.sky.mesh.position.copy(cam.pos);
    this.core.begin();
    this.scene.updateMatrixWorld();
    const { ink, bloom, bloomThr, grade, tint, ...extra } = look as LookSpec & Record<string, unknown>;
    void tint;
    const known = new Set(['top', 'hor', 'bot', 'sunDir', 'sunSize', 'sunCol', 'stars', 'fog', 'fogD', 'hemiSky', 'hemiGround', 'hemi', 'keyColor', 'key', 'keyDir', 'shadow']);
    const passthrough = Object.fromEntries(Object.entries(extra).filter(([k]) => !known.has(k)));
    this.core.view(this.scene, 1, { clear: new THREE.Color(look.hor), ink, inkFar: 90, bloom, bloomThreshold: bloomThr, focus: cam.focus, aperture: cam.aperture, ...passthrough } as never);
    const g: Grade = { ...DEFAULT_GRADE, ...(grade ?? {}) } as Grade;
    this.core.setGlitch(0, t);
    this.core.finish(g);
    void noise1;
  }

  private applyLook(look: LookSpec, tgt: THREE.Vector3) {
    this.hemi.color.set(look.hemiSky);
    this.hemi.groundColor.set(look.hemiGround);
    this.hemi.intensity = look.hemi;
    this.key.color.set(look.keyColor);
    this.key.intensity = look.key;
    const kd = V(...look.keyDir).normalize();
    this.key.target.position.copy(tgt);
    this.key.position.copy(tgt).addScaledVector(kd, 80);
    const sc = this.key.shadow.camera;
    if (sc.right !== look.shadow) {
      sc.left = sc.bottom = -look.shadow;
      sc.right = sc.top = look.shadow;
      sc.updateProjectionMatrix();
    }
    this.fog.color.set(look.fog);
    this.fog.density = look.fogD;
    const u = this.sky.uniforms;
    u.uTop.value.set(look.top);
    u.uHor.value.set(look.hor);
    u.uBot.value.set(look.bot);
    u.uSun.value.set(...(look.sunDir ?? [0, 1, 0]));
    u.uSunSize.value = look.sunSize ?? 0;
    u.uSunCol.value.set(look.sunCol ?? '#ffffff');
    u.uStars.value = look.stars ?? 0;
    this.scene.background = null;
    for (const e of this.cast.values()) (e.actor.colorMat.uniforms.uTint.value as THREE.Color).setRGB(...(look.tint ?? [1, 1, 1]));
  }

  dispose() {
    this.core.dispose();
  }
}
void (null as unknown as StumblePose);
