import { hand, limb } from '../../../src/engine/char/scratch_hands';
const g = window as any;
// cell: forearm stub (vertical, wrist at origin) + hand; gestures x kind x side
g.cell = (kind: string, side: number, gest: string, view: number, sleeve: string | null, rot: number, S = 3) => {
  const W = 300, H = 470, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const c = cv.getContext('2d')!; c.fillStyle = '#fff'; c.fillRect(0, 0, W, H);
  const npc = kind === 'npc', skin = npc ? '#a8a8a8' : '#ffffff', r = npc ? [31, 28, 25] : [29, 26, 23];
  c.save(); c.translate(W / 2 + rot * 60, 30); c.scale(S, S);
  const ang = rot; // forearm direction from down
  const wr: [number, number] = [0, 0];
  const el: [number, number] = [-Math.sin(ang) * 60, -Math.cos(ang) * 60];
  const sl = sleeve ?? skin;
  limb(c, [[el[0] - Math.sin(ang) * 20, el[1] - Math.cos(ang) * 20], el, wr], [r[1], r[1], r[2] - 1], sl);
  hand(c, wr, ang, side, gest as any, skin, npc ? 0.88 : 1, { view: view as any, wr: r[2] - 1, cuff: sl !== skin });
  c.restore();
  return cv.toDataURL('image/png');
};
