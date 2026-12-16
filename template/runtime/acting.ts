// Default acting of the template: mood -> face, idle breathing, blinking, a talk bob while the character's word is on.
// Pure function of (character, context). A film can pass its own `acting` to StoryFilm for hand-made performances; the
// chars kit (src/engine/kit/chars.ts, agent "chars": perform(who, clip, t0, t)) plugs in through adaptKitActing().
import type { StumblePose } from '../../src/engine/stumbledraw';
import type { CastMember, PlanShot, PlanWord } from './types';

export interface ActCtx {
  t: number; // film time
  local: number; // seconds since the shot started
  shot: PlanShot;
  mood: string;
  speaking: boolean;
  /** 0..1 inside the current word, -1 when nobody speaks */
  wordPhase: number;
  slot: number; // index among the shot's cast (0 = subject)
  count: number; // how many characters are on screen
  word?: PlanWord;
  index: number; // stable index of the character in the cast (for phase offsets)
}
export type ActingFn = (who: CastMember, c: ActCtx) => StumblePose;

const FACES: Record<string, StumblePose['face']> = { tense: 'pill', calm: 'pill', panic: 'panic', funny: 'happy', awe: 'shock', angry: 'angry', relieved: 'relieved', cold: 'cold', dizzy: 'dizzy' };
const ARMS: Record<string, string> = { tense: 'relax', calm: 'down', panic: 'up', funny: 'shrug', awe: 'cheer', angry: 'hips', relieved: 'down', cold: 'chest' };

export const defaultActing: ActingFn = (who, c) => {
  const ph = 1.7 * (c.index + 1);
  const subject = c.slot === 0;
  const mood = c.mood in FACES ? c.mood : 'calm';
  const talk = c.speaking && subject;
  const blinkOk = (FACES[mood] ?? 'pill') === 'pill';
  // a short reaction pop for the first 0.35 s of a shot that has a mood (anticipation + overshoot)
  const pop = c.local < 0.35 ? Math.sin((c.local / 0.35) * Math.PI) : 0;
  return {
    face: FACES[mood],
    arms: subject || mood === 'panic' ? ARMS[mood] : 'down',
    tilt: 0.025 * Math.sin(c.t * 1.6 + ph) + (talk ? 0.04 * Math.sin(c.t * 7 + ph) : 0),
    bob: 3 * Math.sin(c.t * 2.2 + ph) + (talk ? 7 * Math.abs(Math.sin(c.wordPhase * Math.PI)) : 0),
    squash: 0.06 * pop - (talk ? 0.03 * Math.sin(c.wordPhase * Math.PI) : 0),
    look: 0.35 * Math.sin(c.t * 0.5 + ph),
    blink: blinkOk && (c.t + ph * 0.61) % 3.1 < 0.08,
    sweat: mood === 'panic' ? (c.t * 0.7 + ph) % 1 : undefined,
  };
};

/** adapter for src/engine/kit/chars.ts: perform(who, clipName, t0, t) -> StumblePose. clip = the shot's mood mapped to a clip name. */
export function adaptKitActing(mod: Record<string, unknown>): ActingFn | null {
  const perform = mod.perform as ((who: string, clip: string, t0: number, t: number, o?: { seed?: number }) => StumblePose) | undefined;
  if (typeof perform !== 'function') return null;
  const CLIP: Record<string, string> = { tense: 'nervous', calm: 'idle', panic: 'panic', funny: 'doubleTake', awe: 'shock', angry: 'tantrum', relieved: 'idle', cold: 'crossArms', dizzy: 'stagger' };
  return (who, c) => {
    try {
      const p = perform(who.id, c.speaking && c.slot === 0 ? 'talk' : (CLIP[c.mood] ?? 'idle'), c.t - c.local, c.t, { seed: c.index });
      return p ?? defaultActing(who, c);
    } catch {
      return defaultActing(who, c);
    }
  };
}
