import { FilmDef } from '../../types';
import { CamTest, KINDS, SLOT } from './film';

export const camtest: FilmDef = {
  id: 'CamTest',
  duration: KINDS.length * SLOT,
  words: [],
  create: (canvas, o) => {
    const e = new CamTest(canvas, o);
    return { frame: (t) => e.frame(t), dispose: () => e.dispose() };
  },
};
