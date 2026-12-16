// STUB planner (template/INTERFACES.md): used only while src/engine/kit/planner.ts (agent "pacing") is not in the tree.
// Same contract: planShots(words, opts) -> shot skeleton snapped to word starts. Deterministic from opts.seed.
import type { Beat, PlanShot, PlanWord } from '../runtime/types';

export interface StubPlanOpts {
  duration: number;
  seed?: number;
  beats?: Beat[];
  sets?: string[];
  cast?: string[];
  /** [min, max] seconds of a normal shot */
  targetShotLen?: [number, number];
}

function rng(seed: number) {
  let s = (seed ^ 0x9e3779b9) >>> 0;
  return () => {
    s = (Math.imul(s ^ (s >>> 15), 1 | s) + 0x6d2b79f5) >>> 0;
    let t = s;
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (((t ^ (t >>> 14)) >>> 0) % 100000) / 100000;
  };
}

const RECIPES: Record<string, string[]> = {
  establishing: ['crane-down', 'push-in-wide', 'orbit-slow'],
  wide: ['push-in-wide', 'orbit-slow', 'dolly-side'],
  medium: ['push-in-medium', 'dolly-side', 'low-hero'],
  close: ['push-in-close', 'handheld-close', 'rack-focus'],
  insert: ['macro-push', 'top-down'],
};
const GRAMMAR = ['wide', 'medium', 'close', 'medium', 'insert', 'close', 'wide', 'medium'];

export function planShots(words: PlanWord[], o: StubPlanOpts): PlanShot[] {
  const R = rng(o.seed ?? 1);
  const [lo, hi] = o.targetShotLen ?? [1.3, 2.4];
  const beats = o.beats ?? [];
  const forced = new Set(beats.map((b) => +b.t0.toFixed(3)));
  const starts = words.map((w) => w.s);
  const afterPunct = new Set(words.map((w, i) => (w.p && /[.,!?;:]/.test(w.p) && words[i + 1] ? words[i + 1].s : -1)));
  const cuts: number[] = [0];
  let t = 0;
  while (t < o.duration - 0.6) {
    // a normal shot lasts lo..hi s; one in five is a quick insert, one in six a longer hold
    const k = R();
    const want = k < 0.2 ? lo * 0.6 : k > 0.84 ? hi * 1.5 : lo + (hi - lo) * R();
    const nextForced = beats.map((b) => b.t0).filter((x) => x > t + 0.4).sort((a, b) => a - b)[0];
    let target = t + want;
    if (nextForced !== undefined && nextForced < target + 0.6) target = nextForced;
    // snap to the word start nearest the target, preferring the word after a comma/full stop
    let best = target;
    let bs = 1e9;
    for (const s of starts) {
      if (s <= t + 0.45 || s > o.duration - 0.5) continue;
      const d = Math.abs(s - target) - (afterPunct.has(s) ? 0.25 : 0) - (forced.has(+s.toFixed(3)) ? 0.5 : 0);
      if (d < bs) {
        bs = d;
        best = s;
      }
    }
    if (bs > 0.7) best = target; // no word near: cut on the time
    cuts.push(+best.toFixed(3));
    t = best;
  }
  cuts.push(o.duration);
  const sets = o.sets?.length ? o.sets : [''];
  const shots: PlanShot[] = [];
  let g = 0;
  let lastBeat = '';
  for (let i = 0; i < cuts.length - 1; i++) {
    const a = cuts[i];
    const b = cuts[i + 1];
    const beat = beats.find((x) => a >= x.t0 - 1e-6 && a < x.t1) ?? null;
    if ((beat?.id ?? '') !== lastBeat) {
      g = 0;
      lastBeat = beat?.id ?? '';
    }
    let size = g === 0 ? (beat?.size ?? 'wide') : GRAMMAR[g % GRAMMAR.length];
    if (beat?.label === 'gag' || beat?.label === 'reaction') size = g % 2 ? 'medium' : 'close';
    const pool = RECIPES[size] ?? RECIPES.medium;
    const hold = (beat?.label === 'gag' || beat?.label === 'reaction') && g % 2 === 1;
    shots.push({
      id: `${beat?.id ?? 'b'}_${g}`,
      a,
      b,
      size,
      recipe: beat?.recipe && g === 0 ? String(beat.recipe) : hold ? 'static-hold' : pool[Math.floor(R() * pool.length)],
      beat: beat?.id ?? '',
      set: beat?.set ?? sets[Math.floor(i / 5) % sets.length],
      mood: beat?.mood,
      cast: beat?.cast ?? (o.cast?.length ? [o.cast[0]] : []),
      hold,
      gag: beat?.label === 'gag',
      text: g === 0 && beat?.text ? beat.text : undefined,
      seed: (o.seed ?? 1) * 1000 + i,
    });
    g++;
  }
  return shots;
}
