// PNG-only preview of the Gate cast (no three.js): draws (id, move, opts) cells with the real drawer.
import { drawChar, HA, EXT_STATE } from '../../src/engine/char/scratch';
import { initCharacters } from '../../src/engine/char/init';
import { castSpec, pose, blendPose, track, SEQ, spinView, type CastId } from '../../src/films/gate/cast';
const g = window as any;
g.initChars = (base: string) => initCharacters(base);
g.anchors = () => JSON.stringify({ eyes: [HA.eyes(0), HA.eyes(1)], mouth: [HA.mouth(0), HA.mouth(1)], lip: HA.lip(0) });
g.drawCell = (id: string, move: string, o: any, raw: any, dots: boolean) => {
  const cv = document.createElement('canvas'); cv.width = 2048; cv.height = 2048;
  const c = cv.getContext('2d')!; c.setTransform(2, 0, 0, 2, 0, 0);
  let oo = o; if (move === 'spin' && o.phase !== undefined) { const sv = spinView(o.phase); oo = { ...o, view: sv.view, facing: sv.facing }; }
  const p = raw ? { ...pose(id as any, move as any, oo), ...raw } : pose(id as any, move as any, oo);
  drawChar(c, castSpec(id as any), p);
  if (dots) for (const k of Object.keys(EXT_STATE.out)) { const q = EXT_STATE.out[k]; c.fillStyle = '#f0f'; c.beginPath(); c.arc(q[0], q[1], 7, 0, 7); c.fill(); }
  g.lastOut = JSON.stringify(EXT_STATE.out);
  return cv.toDataURL('image/png');
};
const KEYS: Record<string, string> = { T: 'traveler', R: 'ruler', S: 'sailor' };
// sequence filmstrip: draws SEQ[name] tracks (columns: the ids present) at ts, cropped + scaled; floor band under the feet
g.drawSeqFrame = (name: string, ts: number, o: { x: number; y: number; w: number; h: number; sc: number }) => {
  const seq = (SEQ as any)[name]; const cols = Object.keys(seq);
  const out = document.createElement('canvas'); out.width = Math.round(o.w * o.sc) * cols.length; out.height = Math.round(o.h * o.sc);
  const oc = out.getContext('2d')!; oc.fillStyle = '#d9d2c2'; oc.fillRect(0, 0, out.width, out.height);
  cols.forEach((k, i) => {
    const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 1024; const c = cv.getContext('2d')!;
    const id = KEYS[k] as CastId; drawChar(c, castSpec(id), track(id, seq[k], ts, {}));
    oc.drawImage(cv, o.x, o.y, o.w, o.h, i * Math.round(o.w * o.sc), 0, Math.round(o.w * o.sc), out.height);
  });
  return out.toDataURL('image/png');
};
void blendPose;
// numeric pose-snap gate: per-frame jump of every numeric pose field along a SEQ track (60 fps)
g.snapCheck = (name: string, ts0: number, dur: number) => {
  const seq = (SEQ as any)[name]; const res: Record<string, { key: string; d: number; t: number }[]> = {};
  const flat = (o: any, pre = '', out: Record<string, number> = {}) => { for (const k of Object.keys(o ?? {})) { const v = o[k], kk = pre + k; if (typeof v === 'number') out[kk] = v; else if (Array.isArray(v) && v.every((x) => typeof x === 'number')) v.forEach((x, i) => (out[kk + i] = x)); else if (v && typeof v === 'object' && !Array.isArray(v)) flat(v, kk + '.', out); } return out; };
  for (const k of Object.keys(seq)) {
    const id = KEYS[k] as CastId; let prev: Record<string, number> | null = null; const worst: Record<string, { d: number; t: number }> = {}; const strs: Record<string, number> = {}; let pstr: any = null;
    for (let i = 0; i <= Math.round(dur * 60); i++) {
      const t = ts0 + i / 60; const p: any = track(id, seq[k], t, {}); const f = flat(p);
      const sv = { face: p.face, view: p.view, gestL: p.gestL, gestR: p.gestR };
      if (pstr) for (const q of Object.keys(sv)) if ((sv as any)[q] !== pstr[q]) strs[q] = (strs[q] ?? 0) + 1;
      pstr = sv;
      if (prev) for (const q of Object.keys(f)) { if (q === 'lid' || q.startsWith('run.compass') || q.startsWith('run.gw') || q === 'sweat' || q === 'run.cap.flop' && false) continue; const d = Math.abs(f[q] - (prev[q] ?? f[q])); if (!worst[q] || d > worst[q].d) worst[q] = { d, t }; }
      prev = f;
    }
    res[id] = Object.entries(worst).sort((a, b) => b[1].d - a[1].d).slice(0, 6).map(([key, v]) => ({ key, d: +v.d.toFixed(3), t: +v.t.toFixed(3) })); (res as any)[id + '_strchanges'] = strs;
  }
  return JSON.stringify(res);
};
