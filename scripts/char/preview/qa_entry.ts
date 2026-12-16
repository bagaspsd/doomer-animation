// QA render entry: draws (kind, outfit, pose) at 2x on a transparent canvas (PNG only). Bundled by qa_render.mjs with @scratch aliased to the module under test.
import { wojakSpec } from '../../../src/engine/char/pose_adapter';
import { drawChar } from '@scratch';
import { initCharacters } from '../../../src/engine/char/init';
import { costume } from '../../../src/engine/stumbledraw';
const g = window as any;
g.initChars = (base: string) => initCharacters(base);
g.drawCell = (kind: string, cos: string, pose: any, res = 2) => {
  const cv = document.createElement('canvas'); cv.width = 1024 * res; cv.height = 1024 * res;
  const spec = wojakSpec(costume({ skin: 'pale' } as any), kind as any, { costume: cos });
  const c = cv.getContext('2d')!; c.scale(res, res);
  drawChar(c, spec, pose);
  return cv.toDataURL('image/png');
};
