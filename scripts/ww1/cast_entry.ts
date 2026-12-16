// PNG-only preview of the WW1 cast (no three.js): draws (id, move, opts) cells with the real drawer.
import { drawChar } from '../../src/engine/char/scratch';
import { initCharacters } from '../../src/engine/char/init';
import { castSpec, pose } from '../../src/films/ww1/cast';
const g = window as any;
g.initChars = (base: string) => initCharacters(base);
g.drawCell = (id: string, move: string, o: any, raw: any) => {
  const cv = document.createElement('canvas'); cv.width = 2048; cv.height = 2048;
  const c = cv.getContext('2d')!; c.setTransform(2, 0, 0, 2, 0, 0);
  const p = raw ? { ...pose(id as any, move as any, o), ...raw } : pose(id as any, move as any, o);
  drawChar(c, castSpec(id as any), p);
  return cv.toDataURL('image/png');
};
