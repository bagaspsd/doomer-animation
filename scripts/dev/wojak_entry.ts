import { costume, StumblePose } from '../../src/engine/stumbledraw';
import { drawWojak, wojakSpec } from '../../src/engine/wojakdraw';
import { COSTUMES } from '../../src/films/titanic2/costumes';
(window as any).drawW = (rows: { key: string; kind: 'wojak' | 'npc'; pose: StumblePose }[], w = 400) => {
  const cv = document.getElementById('c') as HTMLCanvasElement;
  cv.width = w * rows.length; cv.height = w * 1.0;
  const c = cv.getContext('2d')!;
  c.fillStyle = '#e6edf5'; c.fillRect(0, 0, cv.width, cv.height);
  const tmp = document.createElement('canvas'); tmp.width = 1024; tmp.height = 1024;
  const tc = tmp.getContext('2d')!;
  rows.forEach((r, i) => { drawWojak(tc, wojakSpec(costume((COSTUMES as any)[r.key]), r.kind), r.pose); c.drawImage(tmp, i * w - w * 0.1, -w * 0.02, w * 1.2, w * 1.2); });
};
