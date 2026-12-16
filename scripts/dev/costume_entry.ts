import { drawStumble, resolveSpec } from '../../src/engine/stumbledraw';
import { COSTUMES, registerCostumes } from '../../src/films/titanic2/costumes';
registerCostumes();
(window as any).drawCostumes = (poses: any[]) => {
  const keys = Object.keys(COSTUMES);
  const cv = document.getElementById('c') as HTMLCanvasElement;
  cv.width = 340 * keys.length; cv.height = 340 * poses.length;
  const c = cv.getContext('2d')!;
  c.fillStyle = '#cfd8e6'; c.fillRect(0, 0, cv.width, cv.height);
  const tmp = document.createElement('canvas'); tmp.width = 1024; tmp.height = 1024;
  const tc = tmp.getContext('2d')!;
  poses.forEach((p, row) => keys.forEach((k, col) => { drawStumble(tc, resolveSpec(k), p); c.drawImage(tmp, col * 340 - 10, row * 340, 360, 360); }));
  return keys;
};
