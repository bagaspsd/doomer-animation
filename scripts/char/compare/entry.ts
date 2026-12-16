// Browser entry for the compare tool. Bundled by render_sheet.mjs with @rigmod aliased to the module that exports
// drawWojak(c, spec, pose) + wojakSpec(base, kind): src/engine/wojakdraw.ts (old procedural) or src/engine/char/pose_adapter.ts (new rig).
// Panel-to-pose mapping lives in VIEW_POSE / EXPR_POSE below (the one place to adapt when the rig's pose vocabulary is final).
import { drawWojak, wojakSpec } from '@rigmod';
import { initCharacters } from '../../../src/engine/char/init';
(window as any).initChars = (base: string) => initCharacters(base);
import { costume } from '../../../src/engine/stumbledraw';

const SC = 2.05; // char units per sheet px
type Panel = { id: string; window: number[]; bbox: number[]; cx: number; feet: number; top: number };
const VIEW_POSE: Record<string, any> = {
  front: { face: 'pill', arms: 'down', view: 'front' },
  side34: { face: 'pill', arms: 'down', view: 'side34', turn: 1 },
  back: { face: 'pill', arms: 'down', view: 'back', turn: 1 },
};
const EXPR_POSE: Record<string, any> = {
  smirk: { face: 'smug', expr: 'smirk', view: 'side34' }, angry: { face: 'angry', expr: 'angry', view: 'side34' }, shock: { face: 'shock', expr: 'shock', view: 'side34' },
  worried: { face: 'worried', expr: 'worried', sweat: 1, view: 'side34' }, sad: { face: 'sad', expr: 'sad', view: 'side34' },
};
const g = window as any;
function alphaBBox(cv: HTMLCanvasElement, y1 = 1e9) {
  const c = cv.getContext('2d')!; const w = cv.width, h = Math.min(cv.height, y1);
  const d = c.getImageData(0, 0, w, h).data; let x0 = w, y0 = h, x1 = 0, y1b = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 40) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1b) y1b = y; }
  return [x0, y0, x1, y1b];
}
/** draw one character panel (1024 canvas, feet y=1000) with the module's rig */
function drawFigure(kind: string, pose: any) {
  const tmp = document.createElement('canvas'); tmp.width = 1024; tmp.height = 1024;
  const spec = wojakSpec(costume({ skin: 'pale', hat: 'none', top: 'none', pants: 'none', shoes: 'none' } as any), kind as any, { scale: 1 });
  drawWojak(tmp.getContext('2d')!, spec, pose);
  return tmp;
}
g.renderSheet = (o: { kind: string; layout: any; zoomHead: number; bg: string; poses?: any }) => {
  const L = o.layout[o.kind];
  const cv = document.createElement('canvas'); cv.width = o.layout.sheet[0]; cv.height = o.layout.sheet[1];
  const c = cv.getContext('2d')!; c.fillStyle = o.bg; c.fillRect(0, 0, cv.width, cv.height);
  const vp = { ...VIEW_POSE, ...(o.poses?.views ?? {}) }, ep = { ...EXPR_POSE, ...(o.poses?.exprs ?? {}) };
  for (const p of L.figs as Panel[]) {
    const tmp = drawFigure(o.kind, vp[p.id]);
    c.save(); c.beginPath(); c.rect(p.window[0], p.window[1], p.window[2] - p.window[0], p.window[3] - p.window[1]); c.clip();
    c.translate(p.cx, p.feet); c.scale(1 / SC, 1 / SC); c.drawImage(tmp, -512, -1000); c.restore();
  }
  for (const p of L.heads as Panel[]) {
    const tmp = drawFigure(o.kind, ep[p.id] ?? {});
    const bb = alphaBBox(tmp); const hx = (bb[0] + bb[2]) / 2; const z = o.zoomHead / SC;
    c.save(); c.beginPath(); c.rect(p.window[0], p.window[1], p.window[2] - p.window[0], p.window[3] - p.window[1]); c.clip();
    c.translate((p.bbox[0] + p.bbox[2]) / 2, p.bbox[1]); c.scale(z, z); c.drawImage(tmp, -hx, -bb[1]); c.restore();
  }
  return cv.toDataURL('image/png');
};
