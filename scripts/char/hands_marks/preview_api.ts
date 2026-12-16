import { drawHand, drawProp, drawMark, drawItem, HandGesture, PropName } from '../../../src/engine/char/hands_api';
import armL from '/home/user/ws/shared_char/wojak/arm_lower_front_R.json';
import handR from '/home/user/ws/shared_char/wojak/forearm_hand_front_R.json';
import armL2 from '/home/user/ws/shared_char/wojak/arm_lower_front_L.json';
const cv = document.getElementById('c') as HTMLCanvasElement;
const c = cv.getContext('2d')!;
c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height);
function el(e: any, x: number, y: number, a = 1, tint?: string) { // draw element with its 'wrist' anchor at x,y
  c.save(); c.globalAlpha = a; c.translate(x - e.anchors.wrist[0], y - e.anchors.wrist[1]);
  for (const l of e.layers) { c.fillStyle = tint ?? l.color; c.fill(new Path2D(l.d), 'evenodd'); }
  c.restore();
}
// 1) alignment: their full forearm+hand (red ink overlay) vs their arm_lower + my relax hand
el(handR, 100, 250); 
el(armL, 300, 250); c.save(); c.translate(300, 250); drawHand(c, 'wojak', 'relax', { side: 1 }); c.restore();
el(handR, 500, 250, 0.5, '#f00'); el(armL, 500, 250, 1); c.save(); c.translate(500, 250); drawHand(c, 'wojak', 'relax', { side: 1 }); c.restore();
c.fillStyle = '#c00'; c.font = '16px sans-serif'; c.fillText('theirs | arm_lower + my relax hand | overlay (red = theirs)', 40, 20);
// 2) gestures at the end of the left arm
const G: HandGesture[] = ['open', 'fist', 'point', 'thumb', 'grip', 'cover', 'wave', 'relax'];
G.forEach((g, i) => { const x = 700 + (i % 4) * 150, y = 120 + Math.floor(i / 4) * 220; el(armL2, x, y); c.save(); c.translate(x, y); drawHand(c, i % 2 ? 'npc' : 'wojak', g, { side: -1 }); c.restore(); c.fillText(g, x - 20, y + 130); });
// 3) props held
const P: PropName[] = ['phone', 'mug', 'briefcase', 'clipboard', 'flag', 'binoculars', 'megaphone', 'telescope', 'lantern', 'sign', 'wrench', 'bottle', 'rope'];
P.forEach((p, i) => { const x = 90 + (i % 7) * 240, y = 480 + Math.floor(i / 7) * 330; el(armL2, x, y); c.save(); c.translate(x, y); drawProp(c, 'wojak', p, { side: -1, text: 'NOT SINKABLE', mirror: false, t: 0.3 }); c.restore(); c.fillText(p, x - 20, y + 300); });
// 4) marks
const M = ['!', '?', 'note', 'heart', 'anger', 'star', 'zzz', 'dots', 'bulb', 'sweat', 'shock'] as const;
M.forEach((m, i) => drawMark(c, 'wojak', { kind: m, k: 1 }, { at: [100 + i * 150, 1240], anchors: { headTop: [0, -240], chin: [0, -10], skullW: 70 } as any }, false));
c.fillText('marks (no head drawn: circle = anchors)', 20, 1030);
