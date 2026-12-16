import { drawHand, HAND_POSES } from '../../../src/engine/char/hands';
const cv = document.getElementById('c') as HTMLCanvasElement;
const c = cv.getContext('2d')!;
c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height);
const Z = 1.9;
HAND_POSES.forEach((p, i) => {
  const col = i % 7, row = Math.floor(i / 7);
  for (const [s, side, skin] of [[0, 1, 'wojak'], [1, -1, 'npc']] as const) {
    c.save();
    c.translate(70 + col * 200 + s * 95, 50 + row * 330);
    c.scale(Z * 0.62, Z * 0.62);
    drawHand(c, p, 0, 0, { side, kind: skin });
    c.restore();
  }
  c.fillStyle = '#c00'; c.font = '14px sans-serif'; c.fillText(p, 70 + col * 200, 20 + row * 330);
});
