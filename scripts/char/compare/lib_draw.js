// Draws the traced element library (shared_char/<kind>/*.json) as a sheet: body_<view> + head_<view> joined at the neck anchors; head panels = exp_<id>.
// window.libSheet({kind, layout, els, scale, bg}) -> PNG dataURL (1344x756, same layout as the reference sheet, sheet px = units / scale).
window.libSheet = (o) => {
  const L = o.layout[o.kind], S = o.scale || 2.05, E = o.els;
  const cv = document.createElement('canvas'); cv.width = o.layout.sheet[0]; cv.height = o.layout.sheet[1];
  const c = cv.getContext('2d'); c.fillStyle = o.bg || '#fff'; c.fillRect(0, 0, cv.width, cv.height);
  const paint = (el, ox, oy) => { for (const l of el.layers) { c.fillStyle = l.color; c.save(); c.translate(ox, oy); c.fill(new Path2D(l.d), 'nonzero'); c.restore(); } };
  const missing = [];
  for (const p of L.figs) {
    const view = p.id === 'side34' ? '34' : p.id, b = E['body_' + view], h = E['head_' + view];
    if (!b || !h) { missing.push(p.id); continue; }
    c.save(); c.beginPath(); c.rect(...p.window.slice(0, 2), p.window[2] - p.window[0], p.window[3] - p.window[1]); c.clip();
    c.translate(p.cx, p.feet); c.scale(1 / S, 1 / S);
    const fx = (b.anchors.footL[0] + b.anchors.footR[0]) / 2, fy = Math.max(b.anchors.footL[1], b.anchors.footR[1]) + 12; // toes sit ~12 u below the foot anchors
    const bx = -fx, by = -fy; paint(b, bx, by);
    paint(h, bx + b.anchors.neck[0] - h.anchors.neck[0], by + b.anchors.neck[1] - h.anchors.neck[1]);
    c.restore();
  }
  for (const p of L.heads) {
    const e = E['exp_' + p.id]; if (!e) { missing.push(p.id); continue; }
    c.save(); c.beginPath(); c.rect(p.window[0], p.window[1], p.window[2] - p.window[0], p.window[3] - p.window[1]); c.clip();
    c.translate((p.bbox[0] + p.bbox[2]) / 2, (p.bbox[1] + p.bbox[3]) / 2); const ns = e.nativeScale || 1; c.scale(ns / S, ns / S); paint(e, -e.w / 2, -e.h / 2); c.restore(); // heads are stored normalised to the 3/4 turnaround head: nativeScale restores the sheet's head-panel size
  }
  window.libMissing = missing;
  return cv.toDataURL('image/png');
};
