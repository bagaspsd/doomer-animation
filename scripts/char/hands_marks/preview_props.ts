import { drawHeld, PROP_KINDS } from '../../../src/engine/char/hands';
const cv = document.getElementById('c') as HTMLCanvasElement;
const c = cv.getContext('2d')!;
c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height);
const q = new URLSearchParams(location.search);
PROP_KINDS.forEach((k, i) => {
  const col = i % 4, row = Math.floor(i / 4);
  c.save(); c.translate(250 + col * 480, 230 + row * 460);
  const sc = k === 'wheel' ? 0.9 : k === 'telescope' ? 0.85 : 1.5;
  drawHeld(c, k, 0, 0, { scale: sc, t: Number(q.get('t') ?? 0.3), rot: k === 'telescope' ? -0.35 : 0, hand: { kind: q.get('k') === 'npc' ? 'npc' : 'wojak', scale: 1 } });
  c.restore();
  c.fillStyle = '#c00'; c.font = '20px sans-serif'; c.fillText(k, 40 + col * 480, 30 + row * 460);
});
