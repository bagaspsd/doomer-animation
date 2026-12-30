// verifies 3-frame hit-stop: world pose identical across freeze frames; writes out/key/hitstop_2x2.png frames for hit index
import fs from 'fs'; import path from 'path'; import { launch, openPage, shot, ROOT } from './cb_common.mjs';
const idx = parseInt(process.argv[2] || '5');
const br = await launch(); const page = await openPage(br);
const r = await page.evaluate((i) => { const F = CB.F, h = F.hits[i]; const f = 1 / 60; const ts = [h.t - 0.005, h.t + 0.5 * f, h.t + 1.5 * f, h.t + 2.5 * f, h.t + h.hs + 0.005];
  return { t: h.t, hs: h.hs, frames: h.hs * 60, ts, tw: ts.map(t => CB.tw(t)), hero: ts.map(t => CB.heroFight(t).pos), riv: ts.map(t => CB.rivalFight(h.defs[0].id, t).pos), kind: h.kind }; }, idx);
console.log(JSON.stringify(r));
const same = (a) => a.slice(1, 4).every(p => Math.abs(p.x - a[1].x) < 1e-6 && Math.abs(p.y - a[1].y) < 1e-6);
console.log('freeze frames identical (hero, rival):', same(r.hero), same(r.riv), 'freeze frames =', r.frames.toFixed(2));
const out = path.join(ROOT, 'out/key'); const n = ['a_before', 'b_freeze1', 'c_freeze2', 'd_freeze3', 'e_after'];
for (let k = 0; k < r.ts.length; k++) await shot(page, r.ts[k], path.join(out, `_hs_${n[k]}.png`));
await br.close();
