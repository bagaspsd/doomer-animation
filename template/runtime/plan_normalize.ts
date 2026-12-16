// Turns whatever the planner returns (src/engine/kit/planner.ts by agent "pacing", or template/stubs/planner.stub.ts) into the
// canonical PlanShot[] the template films consume, repairs small problems (gaps, overlaps, unknown sets) and computes the stats.
// Pure data, no three.js: also runs in plain Node (scripts/pipeline/plan.mjs bundles it with esbuild).
import type { Beat, PlanResult, PlanShot, PlanStats, PlanWord } from './types';

const pick = (o: Record<string, unknown>, keys: string[]) => {
  for (const k of keys) if (o[k] !== undefined && o[k] !== null) return o[k];
  return undefined;
};
const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

export interface NormalizeCtx {
  words: PlanWord[];
  beats: Beat[];
  duration: number;
  setIds: string[];
  castIds: string[];
  seed: number;
}

export function normalizePlan(raw: unknown, ctx: NormalizeCtx, source: string): PlanResult {
  const arr: unknown[] = Array.isArray(raw) ? raw : Array.isArray((raw as { shots?: unknown[] })?.shots) ? (raw as { shots: unknown[] }).shots : [];
  if (!arr.length) throw new Error(`planner (${source}) returned no shots`);
  let shots: PlanShot[] = arr.map((r, i) => {
    const o = r as Record<string, unknown>;
    const a = num(pick(o, ['a', 'start', 't0', 's', 'from']), NaN);
    const b = num(pick(o, ['b', 'end', 't1', 'e', 'to']), NaN);
    const dur = num(pick(o, ['dur', 'duration', 'len']), NaN);
    const bb = Number.isFinite(b) ? b : a + dur;
    const beatId = String(pick(o, ['beat', 'beatId', 'label']) ?? '');
    const beat = ctx.beats.find((x) => x.id === beatId) ?? ctx.beats.find((x) => a >= x.t0 && a < x.t1);
    const castRaw = pick(o, ['cast', 'chars', 'characters', 'actors']);
    return {
      ...o,
      id: String(pick(o, ['id', 'name']) ?? `s${String(i).padStart(2, '0')}`),
      a,
      b: bb,
      size: String(pick(o, ['size', 'shotSize', 'class', 'framing']) ?? beat?.size ?? 'medium'),
      recipe: String(pick(o, ['recipe', 'camera', 'rig', 'cam', 'move']) ?? beat?.recipe ?? 'push-in-medium'),
      beat: beat?.id ?? beatId,
      set: String(pick(o, ['set', 'scene', 'location']) ?? beat?.set ?? ''),
      mood: (pick(o, ['mood']) as string | undefined) ?? beat?.mood,
      cast: Array.isArray(castRaw) ? (castRaw as unknown[]).map(String) : typeof castRaw === 'string' ? castRaw.split(',').map((s) => s.trim()) : beat?.cast ?? [],
      seed: num(pick(o, ['seed']), ctx.seed * 1000 + i),
    } as PlanShot;
  });
  shots = shots.filter((s) => Number.isFinite(s.a) && Number.isFinite(s.b)).sort((x, y) => x.a - y.a);
  // contiguous: first starts at 0, each shot ends where the next begins, the last ends at the duration
  shots[0].a = 0;
  for (let i = 0; i < shots.length - 1; i++) shots[i].b = shots[i + 1].a;
  shots[shots.length - 1].b = ctx.duration;
  shots = shots.filter((s) => s.b - s.a > 0.12);
  for (let i = 0; i < shots.length - 1; i++) shots[i].b = shots[i + 1].a;
  // sets: unknown or missing -> the beat's set, else cycle the story's sets by beat order
  const beatSets = new Map<string, string>();
  shots.forEach((s) => {
    if (!ctx.setIds.includes(s.set)) {
      const key = s.beat || s.id;
      if (!beatSets.has(key)) beatSets.set(key, ctx.setIds[beatSets.size % Math.max(1, ctx.setIds.length)] ?? '');
      s.set = beatSets.get(key)!;
    }
    s.cast = s.cast.filter((c) => ctx.castIds.includes(c));
    if (!s.cast.length && ctx.castIds.length) s.cast = [ctx.castIds[0]];
    s.speaker = s.speaker ?? s.cast[0];
  });
  // which word does each cut land on
  const starts = ctx.words.map((w) => w.s);
  shots.forEach((s) => {
    let best = -1;
    let bd = 1e9;
    starts.forEach((t, i) => {
      const d = Math.abs(t - s.a);
      if (d < bd) {
        bd = d;
        best = i;
      }
    });
    if (bd < 0.1) s.anchorWord = best;
  });
  return { shots, source, duration: ctx.duration, stats: planStats(shots, ctx.words, ctx.duration) };
}

const q = (a: number[], p: number) => {
  const s = [...a].sort((x, y) => x - y);
  return s.length ? s[Math.min(s.length - 1, Math.max(0, Math.round((s.length - 1) * p)))] : 0;
};

export function planStats(shots: PlanShot[], words: PlanWord[], duration: number): PlanStats {
  const len = shots.map((s) => s.b - s.a);
  const cuts = shots.slice(1).map((s) => s.a);
  const onWord = cuts.filter((t) => words.some((w) => Math.abs(w.s - t) < 0.1)).length;
  const hist = (key: 'size' | 'recipe') => shots.reduce<Record<string, number>>((m, s) => ((m[s[key]] = (m[s[key]] ?? 0) + 1), m), {});
  const r = (x: number) => Math.round(x * 100) / 100;
  return {
    shots: shots.length,
    cutsPerMin: r((cuts.length / duration) * 60),
    mean: r(len.reduce((a, b) => a + b, 0) / len.length),
    median: r(q(len, 0.5)),
    p10: r(q(len, 0.1)),
    p90: r(q(len, 0.9)),
    min: r(Math.min(...len)),
    max: r(Math.max(...len)),
    under1sPct: r((100 * len.filter((l) => l < 1).length) / len.length),
    over4sPct: r((100 * len.filter((l) => l > 4).length) / len.length),
    cutsOnWordPct: cuts.length ? r((100 * onWord) / cuts.length) : 100,
    sizes: hist('size'),
    recipes: hist('recipe'),
  };
}

/** call whichever planner function a module exports; the first of these names that exists wins */
export const PLANNER_NAMES = ['planShots', 'planStory', 'planFilm', 'makePlan', 'buildPlan', 'plan', 'default'];
export function callPlanner(mod: Record<string, unknown>, words: PlanWord[], opts: Record<string, unknown>): { raw: unknown; fn: string } {
  for (const n of PLANNER_NAMES) {
    const f = mod[n];
    if (typeof f === 'function') return { raw: (f as (w: PlanWord[], o: Record<string, unknown>) => unknown)(words, opts), fn: n };
  }
  throw new Error(`the planner module exports none of: ${PLANNER_NAMES.join(', ')} (exports: ${Object.keys(mod).join(', ')})`);
}

/**
 * beats.md -> the planner's own label format (src/engine/kit/planner.ts BeatLabel: { t, beat, gag, location, size, hold }).
 * Other planners ignore `labels` and read `beats` (both are passed in opts).
 */
export function beatsToLabels(beats: Beat[]): Record<string, unknown>[] {
  const BEAT: Record<string, string> = { hook: 'hook', setup: 'setup', escalation: 'escalation', insert: 'escalation', gag: 'twist', reaction: 'twist', payoff: 'payoff', button: 'payoff' };
  const GAG: Record<string, string> = { gag: 'reaction', reaction: 'reaction', insert: 'insert' };
  const SIZE: Record<string, string> = { wide: 'wide', establishing: 'wide', medium: 'medium', close: 'close', 'extreme-close': 'close', insert: 'macro', macro: 'macro' };
  return beats.map((b, i) => ({
    t: b.t0,
    beat: BEAT[b.label],
    gag: GAG[b.label],
    // only the first beat of a set starts a new location (the planner makes a wide establishing shot of it)
    location: b.set && (i === 0 || beats[i - 1].set !== b.set) ? b.set : undefined,
    size: b.size ? SIZE[String(b.size)] : undefined,
    hold: typeof b.hold === 'number' ? b.hold : undefined,
  }));
}
