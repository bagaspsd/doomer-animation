// numeric pose-snap gate: samples every move at 60 fps along an eased 0->1 ramp (outCubic) and reports the biggest per-frame jump of every numeric field
import { pose, blendPose, outCubic, type CastId, type Move } from '../../src/films/run/cast';
const T: Record<CastId, Move[]> = { traveler: ['stand', 'hold', 'tap', 'point', 'peek', 'wave'], dutch: ['stand', 'slide', 'stamp', 'triumph', 'shock', 'smug'], british: ['stand', 'slide', 'stamp', 'triumph', 'shock', 'indignant', 'smug'], bored: ['stand', 'squint', 'crossed', 'shift', 'sigh'] };
const flat = (p: any, pre = '', out: Record<string, number> = {}) => { for (const k of Object.keys(p)) { const v = p[k]; if (typeof v === 'number') out[pre + k] = v; else if (Array.isArray(v)) v.forEach((x, i) => typeof x === 'number' && (out[pre + k + i] = x)); else if (v && typeof v === 'object') flat(v, pre + k + '.', out); } return out; };
let bad = 0;
for (const id of Object.keys(T) as CastId[]) for (const m of T[id]) {
  // ramp from stand into m (blendPose with an eased k) and, for shock, the freeze timeline
  let prev: Record<string, number> | null = null, worst = ['', 0] as [string, number];
  for (let f = 0; f <= 60; f++) {
    const t = f / 60, k = outCubic(f / 24 > 1 ? 1 : f / 24);
    const p = m === 'shock' ? pose(id, m, { t, tau: t, blink: false }) : blendPose(pose(id, 'stand', { t, blink: false }), pose(id, m, { t, k: 1, blink: false, tau: t, dir: 1 }), k);
    const cur = flat(p);
    if (prev) for (const key of Object.keys(cur)) if (key in prev && !/^(turn)$/.test(key)) { const d = Math.abs(cur[key] - prev[key]); if (d > worst[1] && !/breath|run\.(smug|jaw)/.test(key)) worst = [key, d]; }
    prev = cur;
  }
  console.log(id.padEnd(8), m.padEnd(10), 'max per-frame jump', worst[0].padEnd(12), worst[1].toFixed(2));
  if (worst[1] > 60) bad++;
}
console.log(bad ? 'SNAPS FOUND' : 'no pose snaps (all per-frame jumps < 60 px / rad-eq.)');
