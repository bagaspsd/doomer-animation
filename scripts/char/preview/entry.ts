// PNG-only costume/pose preview: draws (kind, costume, pose) cells with the real rig (no video, no three.js).
import { wojakSpec } from '../../../src/engine/char/pose_adapter';
import { drawChar } from '@scratch';
import { initCharacters } from '../../../src/engine/char/init';
import { costume } from '../../../src/engine/stumbledraw';
import { drawProp } from '../../../src/engine/char/props';
const g = window as any;
g.initChars = (base: string) => initCharacters(base);
g.drawCell = (kind: string, cos: string, pose: any, res = 1) => {
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 1024;
  const spec = wojakSpec(costume({ skin: 'pale' } as any), kind as any, { costume: cos });
  drawChar(cv.getContext('2d')!, spec, pose);
  if (!pose.prop) return cv.toDataURL('image/png');
  // optional held prop (e.g. the ship's wheel) drawn BEHIND the figure so the hands/arms stay in front of the rim
  const out = document.createElement('canvas'); out.width = 1024; out.height = 1024; const o = out.getContext('2d')!;
  const wheel = () => { o.save(); o.translate(512, 1000); drawProp(o, pose.prop.kind, pose.prop.x, pose.prop.y, { scale: pose.prop.s ?? 1, rot: pose.prop.rot ?? 0 }); o.restore(); };
  if (pose.prop.front) { o.drawImage(cv, 0, 0); wheel(); } else { wheel(); o.drawImage(cv, 0, 0); }
  // wheel in front of the body, but the hands (and a bit of forearm) stay on top of the rim: re-stamp the figure inside small discs around the grip points
  const gr = [pose.handL, pose.handR].filter(Boolean) as number[][];
  if (pose.prop.front) for (const h of gr) { o.save(); o.beginPath(); o.arc(512 + h[0], 1000 + h[1], 62, 0, Math.PI * 2); o.clip(); o.drawImage(cv, 0, 0); o.restore(); }
  return out.toDataURL('image/png');
};
