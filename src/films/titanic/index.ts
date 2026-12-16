import { FilmDef } from '../../types';
import { DURATION, Film } from './film';
import { TitanicHud } from './Hud';
import { WORDS } from './times';

export const titanic: FilmDef = {
  id: 'Titanic',
  duration: DURATION,
  words: WORDS,
  voice: 'titanic/voice.wav',
  // word-by-word bold white captions with a thick black outline in the lower third
  captions: { words: 1, lead: 0.08, y: 0.79, size: 96, stroke: 22, strokeColor: '#0a0a0a', color: '#ffffff', shadow: '0px 6px 0px rgba(0,0,0,0.5)' },
  overlay: TitanicHud,
  create: async (canvas, o) => Film.create(canvas, o),
};
