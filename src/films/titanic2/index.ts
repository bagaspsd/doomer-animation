import { staticFile } from 'remotion';
import { FilmDef } from '../../types';
import { initCharacters } from '../../engine/char/init';
import { DURATION, Film } from './film';
import { Film as FilmScratch } from './film_scratch';
import { MotionFilm, MOTION_DURATION } from './film_motion';
import { R11Film } from './film_r11';
import { WORDS } from '../titanic/times';

export const titanicR8: FilmDef = {
  id: 'TitanicR8',
  duration: DURATION,
  words: WORDS,
  voice: 'titanic/voice.wav',
  // captions: the measured reference look (Captions.tsx defaults)
  captions: { lead: 0, size: 72, stroke: 10 },
  create: async (canvas, o) => {
    await initCharacters(staticFile('char'));
    return Film.create(canvas, o);
  },
};

/** R10 test registration: same film, actors drawn by the from-scratch drawer (src/engine/char/scratch.ts) */
export const titanicR10: FilmDef = {
  ...titanicR8,
  id: 'TitanicR10',
  create: async (canvas, o) => {
    await initCharacters(staticFile('char'));
    return FilmScratch.create(canvas, o);
  },
};

/** R13 back-to-basics: 10 s continuous camera + character motion test in the 3D bridge */
export const motionTest: FilmDef = {
  ...titanicR8,
  id: 'MotionTest10',
  duration: MOTION_DURATION,
  words: [],
  create: async (canvas, o) => {
    await initCharacters(staticFile('char'));
    return new MotionFilm(canvas, o);
  },
};

/** R11: the full episode rebuilt on the measured motion recipe (same script, same narration timing as R10) */
export const titanicR11: FilmDef = {
  ...titanicR8,
  id: 'TitanicR11',
  create: async (canvas, o) => {
    await initCharacters(staticFile('char'));
    return new R11Film(canvas, o);
  },
};
