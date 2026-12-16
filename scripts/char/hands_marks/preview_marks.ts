import { drawMark, MARK_KINDS } from '../../../src/engine/char/marks';
import head from '/home/user/ws/shared_char/wojak/head_front.json';
import worried from '/home/user/ws/shared_char/wojak/exp_sad.json';
import angry from '/home/user/ws/shared_char/wojak/exp_angry.json';
const cv = document.getElementById('c') as HTMLCanvasElement;
const c = cv.getContext('2d')!;
c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height);
function el(e: any, x: number, y: number): [number, number] {
  c.save(); c.translate(x - e.origin[0], y - e.origin[1]);
  for (const l of e.layers) { const p = new Path2D(l.d); c.fillStyle = l.color; c.fill(p, 'evenodd'); }
  c.restore();
  return [x - e.origin[0] + e.anchors.headTop[0], y - e.origin[1] + e.anchors.headTop[1] + 135];
}
const q = new URLSearchParams(location.search);
const ts = [Number(q.get('t') ?? 0.4)];
MARK_KINDS.forEach((k, i) => {
  const col = i % 5, row = Math.floor(i / 5);
  const cx = 170 + col * 330, cy = 60 + row * 400;
  const e = k === 'sweat' || k === 'sweatSpray' ? worried : k === 'anger' || k === 'veins' ? angry : head;
  const [hx, hy] = el(e, cx, cy + 300);
  ts.forEach((t, j) => drawMark(c, k, t, hx, hy, { still: q.get('still') === '1', seed: 3 }));
  c.fillStyle = '#c00'; c.font = '16px sans-serif'; c.fillText(k, cx - 60, cy + 340);
});
