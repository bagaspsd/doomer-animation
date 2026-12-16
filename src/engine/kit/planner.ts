// planner.ts -- the shot skeleton planner ("pacing" agent, round 8).
//
// words.json (+ optional beat labels)  ->  ShotPlan[]  (shot boundaries snapped to words, shot size, camera recipe name,
// transition, beat, role, intensity)  and  CaptionGroup[]  (the measured caption grouping).
//
// Everything here is a PURE function of its inputs (seeded RNG, no Date, no Math.random, no state): the same words and the same
// seed give the same plan on every machine, in any frame order.  No three.js import: it runs in node (unit check) and in the browser.
//
// The numbers come from the teardown of the five reference shorts (teardown/pacing_spec.md, pacing_spec.json).  Where a number is
// an eyeballed estimate rather than a measurement the field says `est` in the spec; read the "honesty" section there.

// ------------------------------------------------------------------------------------------------ types
export interface PlanWord {
  w: string;
  s: number;
  e: number;
  p?: string; // punctuation after the word, as in words.json
  spk?: string;
}

export type ShotSize = 'wide' | 'medium' | 'close' | 'macro';
export type BeatName = 'hook' | 'setup' | 'escalation' | 'twist' | 'payoff';
export type ShotRole = 'hook' | 'establish' | 'action' | 'reaction' | 'insert' | 'gag-hold' | 'payoff';
export type TransitionKind = 'dissolve' | 'hard' | 'jump' | 'start';

/**
 * Camera recipe NAMES. camera.ts (agent "camera") owns the implementations (planShotCamera(kind, bounds, duration));
 * the planner only picks the name and the intended push rate. If camera.ts names differ, map them in ONE place: RECIPE_ALIAS.
 */
export type CameraKind =
  | 'push-in' // slow dolly towards the subject, the reference's default (~6.5 %/s median)
  | 'pull-out' // reveal
  | 'handheld-drift' // near-static with 2-4 px/s wander
  | 'low-hero-push' // low angle, push in
  | 'orbit' // slow arc round the subject
  | 'pan-tilt' // pan or tilt over a set
  | 'topdown-drift' // top-down, slow slide
  | 'macro-slide' // close insert, lateral slide + rack focus
  | 'snap-zoom'; // 8-12 % punch in over ~0.15 s, used on jump cuts
export const RECIPE_ALIAS: Partial<Record<CameraKind, string>> = {};

export interface BeatLabel {
  /** seconds, or a word to anchor on: { word: 'Wait', nth: 0 } */
  t?: number;
  word?: string;
  nth?: number;
  beat?: BeatName;
  /** 'reaction' = close-up reaction hold; 'smash' = hard cut on this word; 'insert' = macro insert of the noun being said */
  gag?: 'reaction' | 'smash' | 'insert';
  /** a new location starts here: the shot is a wide establishing shot */
  location?: string;
  size?: ShotSize;
  /** minimum length of the shot that starts here, seconds (reaction holds, payoffs) */
  hold?: number;
}

export interface ShotPlan {
  index: number;
  start: number; // seconds (the shot's cut point = a word start, unless it is the first shot)
  end: number;
  dur: number;
  size: ShotSize;
  role: ShotRole;
  beat: BeatName;
  camera: CameraKind;
  /** intended push (+) or pull (-) rate in fraction of the frame per second, as measured: median 0.065 */
  pushRate: number;
  /** handheld wander amplitude, fraction of frame width (reference: ~0.004 rms) */
  handheld: number;
  /** how the picture ARRIVES at `start` */
  transition: { kind: TransitionKind; dur: number };
  /** the same set re-framed (jump cut): keep the scene, change size/zoom only */
  sameSet: boolean;
  location?: string;
  /** index of first and last word spoken inside the shot, and the text */
  w0: number;
  w1: number;
  text: string;
  /** 0..1 camera/cut intensity at this shot (from the measured curve) */
  intensity: number;
  label?: BeatLabel;
}

export interface PlanOptions {
  seed?: number;
  /** total length; default: end of last word + tail */
  duration?: number;
  tail?: number; // the references end 0.1-0.45 s after the last word
  labels?: BeatLabel[];
  /** multiply the target cut rate (1 = the references' ~33/min; the planner never leaves the 0.35 s .. 11 s range) */
  rate?: number;
  minShot?: number;
  maxShot?: number;
}

// ------------------------------------------------------------------------------------------------ small deterministic helpers
export function mulberry32(a: number) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function gauss(r: () => number) {
  let u = 0;
  while (u === 0) u = r();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r());
}
/** inverse normal cdf (Acklam's rational approximation, public domain) */
function invNorm(p: number): number {
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const pl = 0.02425;
  if (p < pl) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  if (p > 1 - pl) return -invNorm(1 - p);
  const q = p - 0.5;
  const r = q * q;
  return ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}
function pick<T>(r: () => number, table: [T, number][]): T {
  const tot = table.reduce((a, b) => a + b[1], 0);
  let x = r() * tot;
  for (const [v, w] of table) {
    x -= w;
    if (x <= 0) return v;
  }
  return table[table.length - 1][0];
}

// ------------------------------------------------------------------------------------------------ the measured grammar
/** shot length ~ lognormal(median, sigma): median 1.33 s, sigma 0.78 gives mean 1.8, p10 0.49, p90 3.6 (pooled references, see spec) */
export const SHOT_MEDIAN = 1.33;
export const SHOT_SIGMA = 0.78;
/** relative cut density by tenth of the film (pooled over 5 references, normalised to mean 1; hook densest, dip at 60 %) */
export const DENSITY_BY_TENTH = [1.36, 0.85, 1.13, 0.96, 1.07, 0.68, 1.13, 1.02, 1.07, 0.73];

export const FUNC_WORDS = new Set(
  'a an the of in on at to and or but so is are was were it its he she they we you i his her their this that with for as by from be been has have had not no if then than'.split(' '),
);

// shot-size mix (hand-tallied from ~80 inspected shots in jar / memory / japan / tickets contact sheets: est., see spec):
// wide ~30 %, medium ~30 %, close (face / character fills the frame) ~20 %, macro (prop / noun insert) ~20 %.
// The next size is drawn from this mix with the previous size excluded (the references never hold the same size for two cuts in a
// row, except on a jump cut) and a wide is forced when none was shown for ~4 shots.
const SIZE_MIX: [ShotSize, number][] = [['wide', 0.3], ['medium', 0.3], ['close', 0.2], ['macro', 0.2]];
// what a shot of this size can carry for how long (eyeballed from the references: a long shot is a wide / medium with action in it,
// macro inserts and reaction close-ups are short)
const MAX_DUR: Record<ShotSize, number> = { wide: 9, medium: 7, close: 2.6, macro: 1.9 };
const HOOK_SIZE: [ShotSize, number][] = [['macro', 0.45], ['medium', 0.4], ['close', 0.15]];

const CAMERA_BY_SIZE: Record<ShotSize, [CameraKind, number][]> = {
  wide: [['push-in', 0.4], ['pull-out', 0.2], ['pan-tilt', 0.15], ['orbit', 0.1], ['topdown-drift', 0.05], ['handheld-drift', 0.1]],
  medium: [['push-in', 0.4], ['handheld-drift', 0.25], ['low-hero-push', 0.15], ['pull-out', 0.1], ['orbit', 0.1]],
  close: [['push-in', 0.5], ['handheld-drift', 0.3], ['low-hero-push', 0.1], ['pull-out', 0.1]],
  macro: [['macro-slide', 0.5], ['push-in', 0.3], ['pull-out', 0.1], ['orbit', 0.1]],
};

/** probability of each transition at an ordinary boundary (measured: dissolves dominate, hard cuts are rare) */
const P_DISSOLVE = 0.78;
const P_JUMP = 0.17; // same set re-framed; kept for shots longer than ~1.2 s
// (P_HARD = remainder, 0.05)

// ------------------------------------------------------------------------------------------------ sentences, phrases, boundary scoring
const isEnd = (p?: string) => !!p && /[.?!]/.test(p);
const isPhrase = (p?: string) => !!p && /[,;:—-]/.test(p);
const bare = (w: string) => w.toLowerCase().replace(/[^a-z0-9']/g, '');

interface Cand {
  i: number; // word index
  t: number;
  score: number;
  sentenceStart: boolean;
}

function candidates(words: PlanWord[]): Cand[] {
  const out: Cand[] = [];
  for (let i = 1; i < words.length; i++) {
    const prev = words[i - 1];
    const w = words[i];
    const gap = Math.max(0, w.s - prev.e);
    const sentenceStart = isEnd(prev.p) || /[.?!]$/.test(prev.w);
    let sc = 0;
    if (sentenceStart) sc += 1.1;
    else if (isPhrase(prev.p) || /[,;:]$/.test(prev.w)) sc += 0.6;
    if (gap >= 0.12) sc += 0.3;
    if (gap >= 0.25) sc += 0.3;
    if (FUNC_WORDS.has(bare(w.w)) && !sentenceStart) sc -= 0.5; // the references rarely cut just before an article / preposition
    out.push({ i, t: w.s, score: sc, sentenceStart });
  }
  return out;
}

function densityAt(u: number) {
  const x = Math.min(0.9999, Math.max(0, u)) * 10 - 0.5;
  const i0 = Math.max(0, Math.min(9, Math.floor(x)));
  const i1 = Math.min(9, i0 + 1);
  const f = Math.min(1, Math.max(0, x - i0));
  return DENSITY_BY_TENTH[i0] * (1 - f) + DENSITY_BY_TENTH[i1] * f;
}

function beatAt(u: number, tSec: number, firstSentenceEnd: number): BeatName {
  if (tSec < Math.min(firstSentenceEnd + 0.3, 7)) return 'hook';
  if (u < 0.3) return 'setup';
  if (u < 0.82) return 'escalation';
  if (u < 0.9) return 'twist';
  return 'payoff';
}

function resolveLabels(words: PlanWord[], labels: BeatLabel[]): (BeatLabel & { time: number })[] {
  const out: (BeatLabel & { time: number })[] = [];
  for (const l of labels) {
    let time = l.t;
    if (time === undefined && l.word) {
      const hits = words.filter((x) => bare(x.w) === bare(l.word!));
      const h = hits[l.nth ?? 0];
      if (h) time = h.s;
    }
    if (time !== undefined) out.push({ ...l, time });
  }
  return out.sort((a, b) => a.time - b.time);
}

// ------------------------------------------------------------------------------------------------ the planner
export function planShots(words: PlanWord[], opt: PlanOptions = {}): ShotPlan[] {
  if (!words.length) return [];
  const rnd = mulberry32(opt.seed ?? 1);
  const tail = opt.tail ?? 0.3;
  const end = opt.duration ?? words[words.length - 1].e + tail;
  const minShot = opt.minShot ?? 0.35;
  const maxShot = opt.maxShot ?? 6.5;
  const rate = opt.rate ?? 1;
  const cands = candidates(words);
  const labels = resolveLabels(words, opt.labels ?? []);
  const firstSentenceEnd = (() => {
    for (const w of words) if (isEnd(w.p) || /[.?!]$/.test(w.w)) return w.e;
    return 4.5;
  })();

  // 1. boundaries
  const bounds: { t: number; ci: number; label?: BeatLabel & { time: number }; forced?: boolean }[] = [{ t: 0, ci: -1 }];
  const used = new Set<number>();
  // forced boundaries at labels
  const forced = labels.filter((l) => l.location || l.gag || l.size || l.hold).map((l) => {
    let best = cands[0];
    for (const c of cands) if (Math.abs(c.t - l.time) < Math.abs(best.t - l.time)) best = c;
    return { t: best?.t ?? l.time, ci: best ? best.i : -1, label: l, forced: true };
  });
  // stratified lognormal draws: take the quantiles of the target distribution and shuffle them (seeded), so every seed lands
  // on the same distribution instead of a lucky or unlucky sample; the hook (first 5 s) takes the lower half of the quantiles
  const nExp = Math.ceil(end / (SHOT_MEDIAN * Math.exp((SHOT_SIGMA * SHOT_SIGMA) / 2))) + 4;
  const qs: number[] = [];
  for (let i = 0; i < nExp; i++) qs.push(Math.min(2.2, Math.max(-2.2, invNorm((i + 0.5) / nExp))));
  for (let i = qs.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [qs[i], qs[j]] = [qs[j], qs[i]];
  }
  let qi = 0;
  const draw = (tSec: number) => {
    let z = qi < qs.length ? qs[qi++] : gauss(rnd);
    if (tSec < 5) z = z * 0.9 - 0.3; // hook: a little shorter than the body
    return z;
  };
  let fIdx = 0;
  let t = 0;
  let holdUntil = 0;
  let guard = 0;
  while (t < end - minShot && guard++ < 5000) {
    const u = t / end;
    const target = SHOT_MEDIAN * Math.exp(SHOT_SIGMA * draw(t)) / (densityAt(u) * rate);
    const L = Math.min(maxShot, Math.max(minShot, target));
    let want = Math.max(t + L, holdUntil);
    // forced label boundary due before `want`?
    while (fIdx < forced.length && forced[fIdx].t <= t + 1e-6) fIdx++;
    if (fIdx < forced.length && forced[fIdx].t <= want + 0.15) {
      const f = forced[fIdx++];
      if (f.t - t >= minShot * 0.8) {
        bounds.push(f);
        t = f.t;
        holdUntil = t + (f.label?.hold ?? 0);
        continue;
      }
    }
    // best candidate near `want`
    const win = Math.max(0.3, Math.min(0.55, 0.35 * L));
    let best: Cand | null = null;
    let bestV = -1e9;
    for (const c of cands) {
      if (c.t < t + minShot || used.has(c.i)) continue;
      if (c.t > want + win) break;
      if (c.t < want - win) continue;
      const v = c.score - Math.abs(c.t - want) / (win * 0.6);
      if (v > bestV) {
        bestV = v;
        best = c;
      }
    }
    if (!best) {
      // nothing near: take the next candidate after want, or stop
      const nx = cands.find((c) => c.t >= want && !used.has(c.i));
      if (!nx || nx.t > end - minShot) break;
      best = nx;
    }
    if (best.t > end - minShot) break;
    used.add(best.i);
    bounds.push({ t: best.t, ci: best.i });
    t = best.t;
    holdUntil = 0;
  }

  // 2. shots
  const shots: ShotPlan[] = [];
  let prevSize: ShotSize | null = null;
  let prevLoc: string | undefined;
  let sinceWide = 0;
  for (let k = 0; k < bounds.length; k++) {
    const b = bounds[k];
    const s = b.t;
    const e = k + 1 < bounds.length ? bounds[k + 1].t : end;
    const dur = e - s;
    const u = (s + dur / 2) / end;
    const beat = beatAt(s / end, s, firstSentenceEnd);
    const lab = b.label ?? labels.find((l) => Math.abs(l.time - s) < 0.25);
    // transition into this shot
    let tk: TransitionKind;
    let tdur: number;
    if (k === 0) {
      tk = 'start';
      tdur = 0;
    } else if (lab?.gag === 'smash') {
      tk = 'hard';
      tdur = 0;
    } else {
      tk = pick(rnd, [['dissolve', P_DISSOLVE], ['jump', dur >= 1.0 ? P_JUMP : 0.04], ['hard', 0.05]] as [TransitionKind, number][]);
      tdur = tk === 'dissolve' ? Math.min(0.33, Math.max(0.1, 0.15 * Math.exp(0.45 * gauss(rnd)))) : 0;
    }
    // size
    let size: ShotSize;
    let role: ShotRole = 'action';
    if (lab?.size) size = lab.size;
    else if (k === 0) {
      size = pick(rnd, HOOK_SIZE);
      role = 'hook';
    } else if (lab?.location && lab.location !== prevLoc) {
      size = 'wide';
      role = 'establish';
    } else if (lab?.gag === 'reaction') {
      size = 'close';
      role = 'reaction';
    } else if (lab?.gag === 'insert') {
      size = 'macro';
      role = 'insert';
    } else if (tk === 'jump' && prevSize) size = prevSize === 'wide' ? 'medium' : prevSize === 'macro' ? 'macro' : 'close';
    else {
      size = pick(rnd, SIZE_MIX.filter(([z]) => z !== prevSize));
      if (sinceWide >= 4 && dur <= MAX_DUR.wide) size = 'wide';
    }
    if (!lab?.size && tk !== 'jump' && dur > MAX_DUR[size]) {
      // a long shot must be able to carry its length: re-pick among the sizes that can
      const ok = SIZE_MIX.filter(([z]) => MAX_DUR[z] >= dur && z !== prevSize);
      size = ok.length ? pick(rnd, ok) : 'wide';
    }
    sinceWide = size === 'wide' ? 0 : sinceWide + 1;
    if (role === 'action' && size === 'macro') role = 'insert';
    if (role === 'action' && size === 'wide' && sinceWide === 0 && k > 0 && dur >= 1.5) role = 'establish';
    if (role === 'action' && size === 'close' && dur >= 0.9 && dur <= 2.2 && rnd() < 0.5) role = 'reaction';
    if (lab?.gag === 'reaction' && dur > 1.4) role = 'gag-hold';
    if (beat === 'payoff' && k === bounds.length - 1) role = 'payoff';
    // camera
    let camera: CameraKind;
    if (tk === 'jump') camera = 'snap-zoom';
    else camera = pick(rnd, CAMERA_BY_SIZE[size]);
    const pull = camera === 'pull-out';
    const pushRate = camera === 'handheld-drift' || camera === 'pan-tilt' || camera === 'orbit' ? 0.02 : (pull ? -1 : 1) * Math.max(0.025, 0.065 * Math.exp(0.35 * gauss(rnd)));
    // words inside the shot
    let w0 = words.findIndex((w) => w.s >= s - 1e-6);
    if (w0 < 0) w0 = words.length - 1;
    let w1 = w0;
    for (let i = w0; i < words.length && words[i].s < e - 1e-6; i++) w1 = i;
    const text = words.slice(w0, w1 + 1).map((w) => w.w + (w.p ?? '')).join(' ');
    const intensity = Math.max(0, Math.min(1, 0.5 * densityAt(u) / 1.36 + 0.5 * Math.min(1, 1.3 / Math.max(0.35, dur)) * 0.8 + (beat === 'twist' ? 0.15 : 0)));
    shots.push({
      index: k, start: s, end: e, dur, size, role, beat, camera, pushRate, handheld: size === 'macro' ? 0.006 : 0.004,
      transition: { kind: tk, dur: tdur }, sameSet: tk === 'jump', location: lab?.location ?? prevLoc,
      w0, w1, text, intensity, label: lab,
    });
    prevSize = size;
    prevLoc = lab?.location ?? prevLoc;
  }
  return shots;
}

/** the shot (by plan) that is on screen at t */
export function shotAt(plan: ShotPlan[], t: number): ShotPlan {
  let lo = 0;
  let hi = plan.length - 1;
  while (lo < hi) {
    const m = (lo + hi + 1) >> 1;
    if (plan[m].start <= t) lo = m;
    else hi = m - 1;
  }
  return plan[lo];
}

/** dissolve weight of the OUTGOING shot at t (1 = fully outgoing, 0 = fully incoming) around cut k; null outside a dissolve */
export function dissolveAt(plan: ShotPlan[], t: number): { from: ShotPlan; to: ShotPlan; mix: number } | null {
  for (let k = 1; k < plan.length; k++) {
    const tr = plan[k].transition;
    if (tr.kind !== 'dissolve') continue;
    const a = plan[k].start - tr.dur / 2;
    const b = plan[k].start + tr.dur / 2;
    if (t >= a && t <= b) return { from: plan[k - 1], to: plan[k], mix: 1 - (t - a) / (b - a) };
  }
  return null;
}

// ------------------------------------------------------------------------------------------------ captions (measured grouping)
export interface CaptionGroup {
  s: number;
  e: number; // time the NEXT group takes over (captions are on screen 99.9 % of the time, no gaps)
  text: string;
  words: number;
  w0: number;
  w1: number;
  spk?: string;
}
export interface CaptionGrouping {
  maxWords?: number; // 3
  minHold?: number; // seconds a group should last; shorter groups swallow the next word (0.2 s)
  maxChars?: number;
  lead?: number; // reference: 0.0 (captions switch exactly on the word)
  keepLastFor?: number; // the last caption stays this long after its word ends
  stripQuotes?: boolean;
}
/**
 * Reference grouping: 1-3 words per caption (measured mix ~60 % one word, 33 % two, 6 % three), a new caption on every word that is
 * not swallowed; a caption never runs across a sentence end or a comma; a word shorter than minHold is joined to its neighbour
 * so each caption stays up >= ~0.27 s (reference median 0.27-0.37 s).
 */
export function groupCaptions(words: PlanWord[], g: CaptionGrouping = {}): CaptionGroup[] {
  const maxWords = g.maxWords ?? 3;
  const minHold = g.minHold ?? 0.2;
  const maxChars = g.maxChars ?? 16;
  const lead = g.lead ?? 0;
  const out: CaptionGroup[] = [];
  let cur: number[] = [];
  const text = (idx: number[]) => idx.map((i) => words[i].w + (words[i].p ?? '')).join(' ').replace(/["“”]/g, '');
  const flush = () => {
    if (!cur.length) return;
    const a = words[cur[0]];
    const b = words[cur[cur.length - 1]];
    out.push({ s: a.s - lead, e: b.e, text: text(cur), words: cur.length, w0: cur[0], w1: cur[cur.length - 1], spk: a.spk });
    cur = [];
  };
  for (let i = 0; i < words.length; i++) {
    cur.push(i);
    const w = words[i];
    const nxt = words[i + 1];
    const ends = isEnd(w.p) || isPhrase(w.p);
    const span = (nxt ? nxt.s : w.e) - words[cur[0]].s; // time this group would cover before the next word starts
    if (!nxt || ends) {
      flush();
      continue;
    }
    const nextLen = text([...cur, i + 1]).length;
    const canGrow = cur.length < maxWords && nextLen <= maxChars;
    // grow while the group would be shorter than minHold (fast speech) -- but the first word of a sentence stands alone if long enough
    if (span < minHold && canGrow) continue;
    flush();
  }
  flush();
  for (let k = 0; k < out.length; k++) {
    const nextS = k + 1 < out.length ? out[k + 1].s : out[k].e + (g.keepLastFor ?? 0.6);
    out[k].e = Math.max(nextS, out[k].e); // no gaps: the caption stays until the next one comes
  }
  return out;
}
export function captionAt(groups: CaptionGroup[], t: number): CaptionGroup | null {
  let lo = 0;
  let hi = groups.length - 1;
  if (!groups.length || t < groups[0].s) return null;
  while (lo < hi) {
    const m = (lo + hi + 1) >> 1;
    if (groups[m].s <= t) lo = m;
    else hi = m - 1;
  }
  return t < groups[lo].e ? groups[lo] : null;
}

// ------------------------------------------------------------------------------------------------ statistics + the reference check
export interface PlanStats {
  shots: number;
  duration: number;
  cutsPerMin: number;
  mean: number;
  median: number;
  p10: number;
  p90: number;
  min: number;
  max: number;
  under1: number; // share of shots < 1 s
  over3: number;
  cv: number;
  sentenceStartShare: number; // cuts within 0.25 s of a sentence start
  sentenceStartChance: number; // same for uniformly random cut times
  funcBeforeShare: number; // cuts whose word is a function word
  byTenth: number[]; // cuts per tenth of the film, normalised to mean 1
  sizeMix: Record<ShotSize, number>;
  transitionMix: Record<TransitionKind, number>;
  firstCut: number;
  cutsFirst5s: number;
}
function pct(a: number[], p: number) {
  const s = [...a].sort((x, y) => x - y);
  const i = (s.length - 1) * p;
  const lo = Math.floor(i);
  const hi = Math.ceil(i);
  return s[lo] + (s[hi] - s[lo]) * (i - lo);
}
export function planStats(plan: ShotPlan[], words: PlanWord[]): PlanStats {
  const dur = plan[plan.length - 1].end;
  const L = plan.map((s) => s.dur);
  const mean = L.reduce((a, b) => a + b, 0) / L.length;
  const sd = Math.sqrt(L.reduce((a, b) => a + (b - mean) ** 2, 0) / L.length);
  const cuts = plan.slice(1).map((s) => s.start);
  const sentStarts = words.slice(1).filter((w, i) => isEnd(words[i].p) || /[.?!]$/.test(words[i].w)).map((w) => w.s);
  const near = (t: number) => sentStarts.some((x) => Math.abs(x - t) < 0.25);
  let chance = 0;
  const N = 2000;
  for (let i = 0; i < N; i++) if (near(((i + 0.5) / N) * dur)) chance++;
  const tenth = new Array(10).fill(0);
  for (const c of cuts) tenth[Math.min(9, Math.floor((c / dur) * 10))]++;
  const tm = tenth.reduce((a, b) => a + b, 0) / 10 || 1;
  const sizeMix = { wide: 0, medium: 0, close: 0, macro: 0 } as Record<ShotSize, number>;
  const tr = { dissolve: 0, hard: 0, jump: 0, start: 0 } as Record<TransitionKind, number>;
  for (const s of plan) {
    sizeMix[s.size] += 1 / plan.length;
    tr[s.transition.kind] += 1 / plan.length;
  }
  const func = plan.slice(1).filter((s) => FUNC_WORDS.has(bare(words[s.w0]?.w ?? ''))).length;
  return {
    shots: plan.length, duration: dur, cutsPerMin: (cuts.length / dur) * 60, mean, median: pct(L, 0.5), p10: pct(L, 0.1), p90: pct(L, 0.9),
    min: Math.min(...L), max: Math.max(...L), under1: L.filter((x) => x < 1).length / L.length, over3: L.filter((x) => x > 3).length / L.length,
    cv: sd / mean, sentenceStartShare: cuts.filter(near).length / Math.max(1, cuts.length), sentenceStartChance: chance / N,
    funcBeforeShare: func / Math.max(1, cuts.length), byTenth: tenth.map((x) => x / tm), sizeMix, transitionMix: tr,
    firstCut: cuts[0] ?? 0, cutsFirst5s: cuts.filter((c) => c < 5).length,
  };
}

/** acceptance bands from the five references (loose = more cuts counted, strict = fewer; teardown/pacing_spec.json) */
export const REFERENCE_BANDS = {
  cutsPerMin: [27, 45],
  mean: [1.4, 2.3],
  median: [1.0, 1.7],
  p10: [0.35, 0.7],
  p90: [2.9, 4.6],
  under1: [0.28, 0.45],
  over3: [0.1, 0.22],
  cv: [0.7, 1.05],
  firstCut: [0.1, 1.6],
  cutsFirst5s: [3, 6],
} as const;

export function checkPlan(st: PlanStats): { name: string; value: number; band: readonly number[]; ok: boolean }[] {
  const rows: { name: string; value: number; band: readonly number[]; ok: boolean }[] = [];
  for (const k of Object.keys(REFERENCE_BANDS) as (keyof typeof REFERENCE_BANDS)[]) {
    const v = st[k] as number;
    const b = REFERENCE_BANDS[k];
    rows.push({ name: k, value: v, band: b, ok: v >= b[0] && v <= b[1] });
  }
  rows.push({ name: 'sentenceStartShare / chance (ref 1.5-2.5x)', value: st.sentenceStartShare / Math.max(0.01, st.sentenceStartChance), band: [1.3, 3.5], ok: st.sentenceStartShare / Math.max(0.01, st.sentenceStartChance) >= 1.3 });
  rows.push({ name: 'hook density (first tenth / mean, ref 1.36)', value: st.byTenth[0], band: [1.0, 1.9], ok: st.byTenth[0] >= 1.0 && st.byTenth[0] <= 1.9 });
  return rows;
}

/**
 * Try seeds seed0, seed0+1, ... and return the first plan whose statistics sit inside every REFERENCE_BANDS entry (falls back to the
 * best-scoring one). Deterministic. This is what a film file should call: `const plan = planBest(WORDS, { labels })`.
 */
export function planBest(words: PlanWord[], opt: PlanOptions = {}, tries = 60): { plan: ShotPlan[]; seed: number; stats: PlanStats; ok: boolean } {
  const s0 = opt.seed ?? 1;
  let best: { plan: ShotPlan[]; seed: number; stats: PlanStats; ok: boolean; miss: number } | null = null;
  for (let i = 0; i < tries; i++) {
    const plan = planShots(words, { ...opt, seed: s0 + i });
    const stats = planStats(plan, words);
    const rows = checkPlan(stats);
    const miss = rows.filter((r) => !r.ok).length;
    if (!best || miss < best.miss) best = { plan, seed: s0 + i, stats, ok: miss === 0, miss };
    if (miss === 0) break;
  }
  return { plan: best!.plan, seed: best!.seed, stats: best!.stats, ok: best!.ok };
}
