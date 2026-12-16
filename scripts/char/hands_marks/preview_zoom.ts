import { drawHand, HandPose, WOJAK_SKIN } from '../../../src/engine/char/hands';
const cv = document.getElementById('c') as HTMLCanvasElement;
const c = cv.getContext('2d')!;
c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height);
const list = (new URLSearchParams(location.search).get('p') || 'relax,open,fist,point,thumbsup,grip').split(',') as HandPose[];
list.forEach((p, i) => {
  c.save(); c.translate(120 + i * 230, 30); c.scale(2.2, 2.2); drawHand(c, p, 0, 0, { side: 1, kind: (new URLSearchParams(location.search).get('k') as any) || 'wojak' }); c.restore();
  c.fillStyle = '#c00'; c.font = '16px sans-serif'; c.fillText(p, 90 + i * 230, 20);
});
