// PNG-only preview of the Run cast (no three.js): draws (id, move, opts) cells with the real drawer.
import { drawChar, HA, EXT_STATE } from '../../src/engine/char/scratch';
import { initCharacters } from '../../src/engine/char/init';
import { castSpec, pose, blendPose, handAnchorPx } from '../../src/films/run/cast';
const g = window as any;
g.initChars = (base: string) => initCharacters(base);
g.anchors = () => JSON.stringify({ eyes: [HA.eyes(0), HA.eyes(1)], mouth: [HA.mouth(0), HA.mouth(1)], lip: HA.lip(0), skull: [HA.skull(0), HA.skull(1)], hw: [-260, -230, -200, -170, -140, -110, -80].map((y) => [y, HA.hw(0, y), HA.hw(1, y)]) });
g.drawCell = (id: string, move: string, o: any, raw: any, dots: boolean) => {
  const cv = document.createElement('canvas'); cv.width = 2048; cv.height = 2048;
  const c = cv.getContext('2d')!; c.setTransform(2, 0, 0, 2, 0, 0);
  const p = raw ? { ...pose(id as any, move as any, o), ...raw } : pose(id as any, move as any, o);
  drawChar(c, castSpec(id as any), p);
  if (dots) for (const k of Object.keys(EXT_STATE.out)) { const q = EXT_STATE.out[k]; c.fillStyle = '#f0f'; c.beginPath(); c.arc(q[0], q[1], 7, 0, 7); c.fill(); }
  g.lastOut = JSON.stringify(EXT_STATE.out); void handAnchorPx;
  return cv.toDataURL('image/png');
};
// ---- sequence filmstrips: draws the reference RUN_SEQ tracks (Dutch | Traveler | British) behind a table band, cropped + scaled
import { track, RUN_SEQ, TABLE_REACH_Y, KIND } from '../../src/films/run/cast';
g.drawSeqFrame = (ts: number, o: { x: number; y: number; w: number; h: number; sc: number; ids?: string[] }) => {
  const ids = (o.ids ?? ['dutch', 'traveler', 'british']) as ('dutch' | 'traveler' | 'british')[];
  const keys: Record<string, any> = { dutch: RUN_SEQ.D, british: RUN_SEQ.B, traveler: RUN_SEQ.T };
  const out = document.createElement('canvas'); out.width = Math.round(o.w * o.sc) * ids.length; out.height = Math.round(o.h * o.sc);
  const oc = out.getContext('2d')!; oc.fillStyle = '#cfd6dc'; oc.fillRect(0, 0, out.width, out.height);
  ids.forEach((id, i) => {
    const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 1024; const c = cv.getContext('2d')!;
    const vis = id !== 'traveler' || (ts >= 8.55 && ts < 13.2);
    if (vis) drawChar(c, castSpec(id), track(id, keys[id], ts, {}));
    const ty = 1000 + TABLE_REACH_Y[KIND[id]] + 12; // table top: just under the palms
    c.fillStyle = '#6d4023'; c.fillRect(0, ty, 1024, 1024 - ty); c.fillStyle = '#8a5a34'; c.fillRect(0, ty, 1024, 9);
    oc.drawImage(cv, o.x, o.y, o.w, o.h, i * Math.round(o.w * o.sc), 0, Math.round(o.w * o.sc), out.height);
  });
  return out.toDataURL('image/png');
};
g.drawBlendFrame = (id: string, a: [string, any], b: [string, any], k: number, o: { x: number; y: number; w: number; h: number; sc: number }) => {
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 1024; const c = cv.getContext('2d')!;
  drawChar(c, castSpec(id as any), blendPose(pose(id as any, a[0], a[1]), pose(id as any, b[0], b[1]), k));
  const out = document.createElement('canvas'); out.width = Math.round(o.w * o.sc); out.height = Math.round(o.h * o.sc); const oc = out.getContext('2d')!; oc.fillStyle = '#cfd6dc'; oc.fillRect(0, 0, out.width, out.height);
  oc.drawImage(cv, o.x, o.y, o.w, o.h, 0, 0, out.width, out.height); return out.toDataURL('image/png');
};
