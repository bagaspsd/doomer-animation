// The beat map of the 82.8 s film: every time in film.ts, performances.ts and Hud.tsx is a word of words.json (never raw seconds),
// so a new take or a tighten moves all of it. at(word, n) is the nth saying of a word; it throws if the word is gone.
import { Word } from '../../types';
import words from './words.json';

export const WORDS = words as Word[];
export function at(w: string, n = 0): number {
  const hit = WORDS.filter((x) => x.w === w)[n];
  if (!hit) throw new Error(`coup: "${w}" (#${n}) is not in words.json: update beats.ts`);
  return hit.s;
}
/** the end of the nth saying of a word */
export function endOf(w: string, n = 0): number {
  const hit = WORDS.filter((x) => x.w === w)[n];
  if (!hit) throw new Error(`coup: "${w}" (#${n}) is not in words.json: update beats.ts`);
  return hit.e;
}

export const W = {
  open: 0,
  // the hook (narrator): "One phone call. One word. If this man says yes, the world you live in today disappears."
  man: at('man'),
  yes0: at('yes'),
  disappears: at('disappears'),
  // timeline A
  august: at('August'),
  tanks: at('Tanks'),
  president: at('president'),
  locked: at('locked'),
  ring: at('home'), // the red phone starts ringing as "home" is said, a second before the general speaks
  general: at('Colonel'), // 15.2: the general's first word
  storm: at('Storm'),
  now1: at('Now'),
  sir: at('Sir'), // the colonel replies
  fire: at('fire'),
  order: at('order'), // "That's an order": the general again
  thats: at("That's"),
  doit: at('Do'),
  looks: at('looks'), // narrator: "The Colonel looks at his hand on the switch, takes one breath."
  switch: at('switch'),
  breath: at('breath'),
  no: at('No'), // the colonel: "No. Stand down."
  down: at('down'),
  dies: at('order', 1), // 32.38 "the order dies": tanks halt, the holiday house drops with its golden padlock
  three: at('Three'),
  collapses: at('collapses'),
  christmas: at('Christmas'),
  shatters: at('shatters'),
  fifteen: at('15'), // 39.32
  countries: at('countries'),
  // the flip
  flip: at('now'), // 41.1 "now rewind the clock"
  rewind: at('Rewind'),
  clock: at('clock'),
  what: at('What'),
  // timeline B
  he: at('he'), // 44.08: the colonel's cold stare begins ("What if HE answered differently?")
  differently: at('differently'),
  yes: at('Yes'), // 45.46 "Yes, sir. Moving in now."
  moving: at('moving'),
  coup: at('coup', 1), // 47.56 "the coup holds"
  holds: at('holds'),
  flags: at('flags'),
  fifteen2: at('15', 1), // 49.06 "those 15 new flags"
  never: at('Never'),
  raised: at('raised'),
  look: at('look'),
  map: at('map'),
  stays: at('stays'),
  red: at('red'),
  y1995: at('1995'),
  cold: at('Cold'),
  y2005: at('2005'),
  internet: at('Internet'),
  splits: at('splits'),
  half: at('half'),
  youtube: at('YouTube'),
  servers: at('servers'),
  y2026: at('2026'),
  superpowers: at('superpowers'),
  launching: at('launching'),
  orbit: at('orbit'),
  exist: at('exist'),
  one: at('One', 2), // 73.6 "One word changed everything."
  quiet: at('quiet'),
  no2: at('no', 1), // 76.78 "one quiet no": the second cold stare begins here
  dark: at('dark'),
  saved: at('saved'),
  timeline: at('timeline'),
  or: at('Or'),
  which: at('Which'), // 81.58 the end card
  end: WORDS[WORDS.length - 1].e + 0.45, // 82.81: 0.45 s after the last word
};
export const DURATION = W.end;

/** The cold stares (the colonel's face holds flat: no brow worry, flat mouth, no blinks): "What if he answered differently?" +
 *  "Yes, sir" (44.1 to 47.1), and "One quiet no ... saved our timeline" (76.8 to 80.4). */
export const STARES: [number, number][] = [[W.he - 0.04, endOf('now', 1)], [W.no2, W.or]];
export const colonelStill = (t: number) => {
  for (const [a, b] of STARES) if (t >= a - 0.25 && t <= b + 0.2) return Math.min(1, (t - (a - 0.25)) / 0.25, (b + 0.2 - t) / 0.2);
  return 0;
};

/** The flip: "now rewind the clock": VHS rewind and chromatic glitch from 41.1 s for about two seconds (a function of t only). */
export const FLIP = { a: W.flip, b: W.flip + 2.0, peak: W.flip + 0.25 };
/** The glitch's strength 0..1: slams in in a few frames, holds with a stutter, falls away over its last 0.5 s. */
export function glitchAmount(t: number): number {
  if (t < FLIP.a || t > FLIP.b) return 0;
  const up = Math.min(1, (t - FLIP.a) / 0.12);
  const down = Math.min(1, (FLIP.b - t) / 0.5);
  const stutter = 0.85 + 0.15 * Math.sin(t * 47) * Math.sin(t * 13);
  return Math.max(0, Math.min(up, down) * stutter);
}
/** The world's own clock during the flip: it runs BACKWARDS (tanks reverse, the house lifts, the map heals) from `now` back to before the order died. */
export function worldTime(t: number): number {
  if (t < FLIP.a || t >= FLIP.b) return t;
  const k = Math.min(1, (t - FLIP.a) / (FLIP.b - FLIP.a));
  const e = k * k * (3 - 2 * k) * 0.6 + k * 0.4;
  return FLIP.a - (FLIP.a - (W.dies - 0.5)) * e;
}
/** Timeline B has begun (the siren is on) from here. */
export const SIREN_ON = W.flip + 0.95;

/** The HUD's year counter (timeline B): null before "1995"; holds 1995 while it is said, ticks fast to 2005 (landing on the word "2005"), holds,
 *  ticks fast to 2026 (landing on the word "2026"), holds. Returns a float: floor is the year shown, the fraction is the tick's slide. */
export function yearAt(t: number): number | null {
  if (t < W.y1995) return null;
  const a0 = W.y1995 + 1.15;
  const b0 = W.y2005 + 0.95;
  const ease = (k: number) => k * k * (3 - 2 * k) * 0.7 + k * 0.3;
  if (t < a0) return 1995;
  if (t < W.y2005) return 1995 + 10 * ease((t - a0) / (W.y2005 - a0));
  if (t < b0) return 2005;
  if (t < W.y2026) return 2005 + 21 * ease((t - b0) / (W.y2026 - b0));
  return 2026;
}
