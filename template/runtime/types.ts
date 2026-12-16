// Shared types of the story template: the plan the planner returns, the set kit contract, looks and the resolved story.
import type * as THREE from 'three';

export type ShotSize = 'extreme-close' | 'close' | 'medium' | 'wide' | 'insert' | 'establishing' | string;

export interface PlanWord {
  w: string;
  s: number;
  e: number;
  p?: string;
}

/** One parsed line of story/<id>/beats.md, anchored to words.json */
export interface Beat {
  id: string;
  label: string;
  t0: number;
  t1: number;
  word?: number | null;
  set?: string;
  mood?: string;
  size?: ShotSize;
  cast?: string[];
  recipe?: string;
  text?: string;
  hold?: number;
  note?: string;
  [k: string]: unknown;
}

/** The shot skeleton a film file consumes (what src/engine/kit/planner.ts must return, after plan_normalize.ts). */
export interface PlanShot {
  id: string;
  a: number; // seconds, snapped to a word start where the planner can
  b: number;
  size: ShotSize;
  recipe: string; // camera recipe name (src/engine/kit/camera.ts) or one of the template's fallback recipes
  beat: string; // id of the beat this shot belongs to ('' if none)
  set: string; // set id from story.json sets[]
  mood?: string;
  cast: string[]; // character ids on screen, the first is the subject
  speaker?: string;
  anchorWord?: number; // index of the word the cut lands on
  hold?: boolean; // a reaction / gag hold (no camera move)
  gag?: boolean;
  text?: string; // HUD / insert text
  seed: number;
  [k: string]: unknown;
}

export interface PlanResult {
  shots: PlanShot[];
  source: string; // 'planner.ts' | 'stub'
  duration: number;
  stats: PlanStats;
}

export interface PlanStats {
  shots: number;
  cutsPerMin: number;
  mean: number;
  median: number;
  p10: number;
  p90: number;
  min: number;
  max: number;
  under1sPct: number;
  over4sPct: number;
  cutsOnWordPct: number;
  sizes: Record<string, number>;
  recipes: Record<string, number>;
}

// ---------------------------------------------------------------- look
export interface LookSpec {
  top: string;
  hor: string;
  bot: string;
  sunDir?: [number, number, number];
  sunSize?: number;
  sunCol?: string;
  stars?: number;
  fog: string;
  fogD: number;
  hemiSky: string;
  hemiGround: string;
  hemi: number;
  keyColor: string;
  key: number;
  keyDir: [number, number, number];
  ink: number;
  bloom: number;
  bloomThr: number;
  tint?: [number, number, number];
  grade?: { exposure?: number; sat?: number; contrast?: number; lift?: number; gain?: number; warm?: number };
  shadow: number;
  [k: string]: unknown; // the post agent's extra fields (vignette, grain, dof, lut ...) pass straight through to Core
}

// ---------------------------------------------------------------- sets
export interface SetBuildOpts {
  seed: number;
  /** 0..1, how dressed the set is (depth layers, clutter) */
  density: number;
  /** the set id of story.json */
  id: string;
  /** where the runtime will move the set's group (kits that work in world space, like the exteriors' sky/ocean, need it) */
  offset?: THREE.Vector3;
}

/** What a set builder returns. Positions are in the set's own local space; the runtime moves each set far away from the others. */
export interface SetInstance {
  group: THREE.Object3D;
  /** the playable volume: cameras are planned around it */
  bounds: THREE.Box3;
  /** named standing spots for characters (feet positions), e.g. 'a', 'b', 'c', 'left', 'right' */
  slots: Record<string, THREE.Vector3>;
  /** what the camera likes to look at (hero prop, window, horizon point) */
  focus: THREE.Vector3;
  /** animate the set at time t (sea, flags, lights) */
  update?: (t: number, ctx: { camPos: THREE.Vector3; camera: THREE.PerspectiveCamera }) => void;
  /** the set draws its own sky: hide the template's gradient dome while it is on */
  ownSky?: boolean;
  /** look override for this set (merged over the story look) */
  look?: Partial<LookSpec>;
  /** y of the floor / sea level */
  groundY?: number;
}
export type SetBuilder = (o: SetBuildOpts) => SetInstance;

// ---------------------------------------------------------------- the resolved story (written by the `film` step)
export interface CastMember {
  id: string;
  name?: string;
  /** version 1 only (Stumble cast) */
  outfit?: 'fabio' | 'lookout' | 'crew' | 'boss';
  /** version 2 (CHARACTERS.md): 'wojak' = White Wojak, the host; 'npc' = Gray NPC, everyone else */
  kind?: 'wojak' | 'npc';
  /** v1: { base, ...StumbleSpec overrides }; v2: a catalog id or { base, ...overrides } */
  costume?: string | Record<string, unknown>;
  /** v2, npc only: the modular look of a real person { preset?, hair?, beard?, mustache?, hat?, outfit?, glasses?, scar?, medals?, colors? } */
  historical?: { preset?: string; who?: string; hair?: string; beard?: string; mustache?: string; hat?: string; outfit?: string; glasses?: string; scar?: string; medals?: string[]; colors?: Record<string, string> };
  face?: string;
  arms?: string;
  seed?: number;
  group?: string;
  legacy?: boolean;
  height?: number;
  role?: string;
}
export interface ResolvedStory {
  id: string;
  film: string;
  comp: string;
  title: string;
  duration: number;
  fps: number;
  look: string | LookSpec;
  sets: { id: string; kit: string; look?: string | LookSpec; density?: number; seed?: number }[];
  cast: CastMember[];
  captions?: Record<string, unknown>;
  beats: Beat[];
  words: PlanWord[];
  music?: Record<string, unknown>;
}
