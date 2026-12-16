// browser entry for the adapter contact sheet (esbuild bundle -> playwright). window.drawRows(rows, w)
import { costume, StumblePose } from '../../src/engine/stumbledraw';
import { drawWojak, wojakSpec } from '../../src/engine/wojakdraw';
import { COSTUMES } from '../../src/films/titanic2/costumes';
(window as any).drawRows = (rows: { key: string; kind: 'wojak' | 'npc'; pose: StumblePose; label?: string; hist?: string }[], w = 300, cols = 6) => {
  const cv = document.getElementById('c') as HTMLCanvasElement;
  const n = rows.length, r = Math.ceil(n / cols);
  cv.width = w * Math.min(cols, n); cv.height = w * r;
  const c = cv.getContext('2d')!;
  c.fillStyle = '#e6edf5'; c.fillRect(0, 0, cv.width, cv.height);
  const tmp = document.createElement('canvas'); tmp.width = 1024; tmp.height = 1024;
  const tc = tmp.getContext('2d')!;
  rows.forEach((row, i) => {
    drawWojak(tc, wojakSpec(costume((COSTUMES as any)[row.key]), row.kind, { historical: row.hist }), row.pose);
    const x = (i % cols) * w, y = Math.floor(i / cols) * w;
    c.drawImage(tmp, x, y, w, w);
    c.fillStyle = '#000'; c.font = '14px sans-serif'; c.fillText(row.label ?? JSON.stringify(row.pose).slice(0, 38), x + 4, y + 14);
  });
};
