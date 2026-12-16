// The word times every shot, prop and HUD text is cut on (never raw seconds): a re-take that moves the words moves the film.
import { Word } from '../../types';
import words from './words.json';

export const WORDS = words as Word[];
export function at(w: string, n = 0) {
  const hit = WORDS.filter((x) => x.w === w)[n];
  if (!hit) throw new Error(`titanic: "${w}" (#${n}) is not in words.json`);
  return hit.s;
}
export function endOf(w: string, n = 0) {
  const hit = WORDS.filter((x) => x.w === w)[n];
  if (!hit) throw new Error(`titanic: "${w}" (#${n}) is not in words.json`);
  return hit.e;
}
export const T = {
  instead: at('instead'),
  wait: at('Wait'),
  exact: at('exact'),
  y1912: at('1912'),
  spotted: at('spotted'),
  slammed: at('slammed'),
  swerve: at('swerve'),
  the1: at('The', 0), // "The ice sliced"
  sliced: at('sliced'),
  later: at('later'),
  gone: at('gone'),
  now: at('Now'),
  flip: at('flip'),
  what1: at('What', 0),
  what2: at('What', 1),
  full: at('full'),
  speed: at('speed'),
  straight2: at('straight', 1),
  here: at('Here'),
  works: at('works'),
  the2: at('The', 1),
  built: at('built'),
  ice3: at('ice', 3), // "ice cube tray"
  tray: at('tray'),
  walls: at('walls'),
  swerving: at('Swerving'),
  six: at('six'),
  under: at('under'),
  but: at('But'),
  crushes: at('crushes'),
  boxes: at('boxes'),
  slam: at('slam'),
  shut: at('shut'),
  lock: at('lock'),
  ocean: at('ocean'),
  in2: at('In', 1),
  massive: at('massive'),
  crash: at('crash'),
  the3: at('The', 2), // "The crew flies"
  flies: at('flies'),
  front2: at('front', 1),
  folds: at('folds'),
  can: at('can'),
  then: at('then'),
  nothing: at('nothing'),
  the4: at('The', 3), // "The ship just sits"
  floating: at('floating'),
  y1500: at('1500'),
  survive: at('survive'),
  no: at('No'),
  wreck: at('wreck'),
  sea: at('sea'),
  blockbuster: at('blockbuster'),
  movie: at('movie'),
  safety: at('safety'),
  today: at('today'),
  written: at('written'),
  end: WORDS[WORDS.length - 1].e + 0.45,
};
export const DURATION = T.end;

/** the VHS rewind glitch: 1 at the flip, easing out, a few jumps */
export function glitch(t: number) {
  const a = T.now;
  const b = T.what1 + 0.5;
  if (t < a || t > b) return 0;
  const k = (t - a) / (b - a);
  const jump = Math.sin(t * 37) > 0.55 ? 0.15 : 0;
  return Math.min(1, (1 - k * k) * 0.95 + jump);
}
