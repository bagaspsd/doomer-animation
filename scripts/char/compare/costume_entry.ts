// Browser entry for the costume sheet: draws each (costume, view) cell as a transparent 1024 px canvas via the module's drawWojak.
import { drawWojak, wojakSpec } from '@rigmod';
import { costume } from '../../../src/engine/stumbledraw';
import { COSTUMES } from '../../../src/films/titanic2/costumes';
(window as any).costumeKeys = () => Object.keys(COSTUMES);
(window as any).drawCell = (key: string, kind: string, pose: any) => {
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 1024;
  const spec = wojakSpec(costume((COSTUMES as any)[key]), kind as any);
  drawWojak(cv.getContext('2d')!, spec, pose);
  return cv.toDataURL('image/png');
};
