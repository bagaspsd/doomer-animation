// Browser harness: draws every historical preset on the traced NPC (shared_char/npc head_front/head_34/head_back + body_*) with the real npc.ts runtime.
import { libraryFromObjects, historicalPasses, drawItems, drawHistoricalHead, drawHistoricalBack, drawHistoricalBodyPass, buildHistorical, BODY_ORDER, View, Anchors, Pt } from '../../../../src/engine/char/npc';
declare const DATA: any;
const S = 2.05;
const lib = libraryFromObjects(DATA.index, DATA.elements, DATA.presets);
function drawEl(ctx: CanvasRenderingContext2D, el: any, at: Pt, skip?: (l: any) => boolean) {
  ctx.save();
  ctx.translate(at[0] - el.origin[0], at[1] - el.origin[1]);
  for (const l of el.layers) { if (skip && skip(l)) continue; ctx.fillStyle = l.color; ctx.fill(new Path2D(l.d), l.rule === 'evenodd' ? 'evenodd' : 'nonzero'); }
  ctx.restore();
}
const abs = (el: any, at: Pt): Anchors => Object.fromEntries(Object.entries(el.anchors as Record<string, Pt>).map(([k, v]) => [k, [at[0] - el.origin[0] + v[0], at[1] - el.origin[1] + v[1]] as Pt]));
export function drawFigure(ctx: CanvasRenderingContext2D, preset: any, view: View, cx: number, neckY: number, bare = false) {
  const spec = buildHistorical({ preset: preset.id }, lib);
  const N: Pt = [cx, neckY];
  const head = DATA.sheet['head_' + view], body = DATA.sheet['body_' + view];
  const P = historicalPasses(spec, lib, view);
  const ha = abs(head, N);
  const pt = (x: number, y: number): Pt => [N[0] + x * S, N[1] + (y - 124) * S];
  const bodyFit = { body: abs(body, N) as Anchors, scale: 1, armL: { shoulder: pt(-61, 148), elbow: pt(-63, 204), wrist: pt(-63, 252) }, armR: { shoulder: pt(61, 148), elbow: pt(63, 204), wrist: pt(63, 252) }, legL: { hip: pt(-21, 236), ankle: pt(-21, 334) }, legR: { hip: pt(21, 236), ankle: pt(21, 334) } };
  if (!bare) drawHistoricalBack(ctx, spec, lib, view, ha, { passes: P });
  drawEl(ctx, body, N);
  if (!bare) for (const pass of BODY_ORDER) drawHistoricalBodyPass(ctx, pass, spec, lib, view, bodyFit, { passes: P });
  drawEl(ctx, head, N);
  if (!bare) drawHistoricalHead(ctx, spec, lib, view, ha, { passes: P });
}
(window as any).run = (mode: string) => {
  const cv = document.getElementById('c') as HTMLCanvasElement;
  const ctx = cv.getContext('2d')!;
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
  const presets = DATA.presets as any[];
  if (mode === 'grid') {
    const cols = 6, cw = 420, ch = 780;
    presets.forEach((p, i) => { ctx.save(); ctx.translate((i % cols) * cw, Math.floor(i / cols) * ch); ctx.scale(0.8, 0.8); drawFigure(ctx, p, 'front', 260, 330); ctx.restore(); ctx.fillStyle = '#c00'; ctx.font = '16px sans-serif'; ctx.fillText(p.id, (i % cols) * cw + 6, Math.floor(i / cols) * ch + 18); });
  } else {
    // views: each preset in front / 34 / back
    const ids = mode.split(',');
    ids.forEach((id, r) => ['front', '34', 'back'].forEach((v, c) => { const p = presets.find((x) => x.id === id)!; ctx.save(); ctx.translate(c * 420, r * 780); ctx.scale(0.8, 0.8); drawFigure(ctx, p, v as View, 260, 330); ctx.restore(); }));
  }
  document.title = 'done';
};
import { setNpcLibrary, loadHistorical, drawHistorical } from '../../../../src/engine/char/npc';
(window as any).runApi = () => {
  setNpcLibrary(lib);
  const cv = document.getElementById('c') as HTMLCanvasElement; const ctx = cv.getContext('2d')!;
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
  const cases: [string, View, number, 1 | -1][] = [['napoleon', 'front', 0, 1], ['lincoln', '34', 0.15, 1], ['admiral_victorian', '34', -0.15, -1], ['pharaoh', 'back', 0.1, 1], ['khan', 'front', 0.2, 1], ['samurai', '34', 0, -1]];
  cases.forEach(([id, view, tilt, facing], i) => {
    const h = loadHistorical(id); const head = DATA.sheet['head_' + view];
    ctx.save(); ctx.translate(210 + (i % 3) * 420, 330 + Math.floor(i / 3) * 520); ctx.scale(facing, 1); ctx.rotate(tilt);
    const A: any = {}; for (const [k, v] of Object.entries(head.anchors as Record<string, Pt>)) A[k] = [v[0] - head.origin[0], v[1] - head.origin[1]];
    ctx.save(); drawEl(ctx, head, [0, 0]); ctx.restore();
    const ha = { ...A, hatSeat: { x: 0, y: A.headTop[1], rot: 0, w: 200 }, skullW: 100 };
    drawHistorical(ctx, h, ha, view, facing, 'behind', { lift: 0, rot: 0, hatOff: false });
    drawEl(ctx, head, [0, 0]);
    drawHistorical(ctx, h, ha, view, facing, 'face', { lift: 0, rot: 0, hatOff: false });
    drawHistorical(ctx, h, ha, view, facing, 'top', { lift: 0, rot: 0, hatOff: false });
    ctx.restore();
  });
};
