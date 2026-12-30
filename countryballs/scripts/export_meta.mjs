// writes assets/audio/events.json (SFX locked to beats/peaks) and out/key/timing.md
import fs from 'fs'; import path from 'path'; import { launch, openPage, ROOT } from './cb_common.mjs';
const br = await launch(); const page = await openPage(br);
const d = await page.evaluate(() => { const B = CB.beats, TL = CB.TL, F = CB.F; const idx = t => B.idx(t + 1e-3); const nearest = (t, arr) => arr.reduce((a, x) => Math.abs(x - t) < Math.abs(a - t) ? x : a, arr[0]);
  return { ev: CB.sfxEvents(), kf: CB.keyframes().map(k => ({ ...k, beat: idx(k.t), beatT: B.at(idx(k.t)), off: k.t - B.at(idx(k.t)), peak: nearest(k.t, B.peaks) })), TL, hits: F.hits.map((h, i) => ({ i, t: h.t, kind: h.kind, wave: h.wave, defs: h.defs.map(x => x.id).join('+'), hs: h.hs, dBeat: h.t - B.at(B.idx(h.t + 1e-3)), pk: nearest(h.t, B.peaks) - h.t })), period: B.period }; });
fs.writeFileSync(path.join(ROOT, 'assets/audio/events.json'), JSON.stringify(d.ev, null, 1)); console.log('events', d.ev.length);
let md = `# Keyframe timing sheet (derived from config/beats.json)\n\nTL: ${JSON.stringify(d.TL, (k, v) => typeof v === 'number' ? +v.toFixed(3) : v)}\n\n| # | file | t (s) | beat idx | beat t | note |\n|---|---|---|---|---|---|\n`;
const files = JSON.parse(fs.readFileSync(path.join(ROOT, 'out/key/keyframes.json'), 'utf8'));
files.forEach((k, i) => { const b = d.kf[i]; md += `| ${k.n} | ${k.file} | ${k.t.toFixed(3)} | ${b.beat} (+${b.off.toFixed(3)}s) | ${b.beatT.toFixed(3)} | ${k.note} |\n`; });
md += `\n## Fight hits (snapped to impact_peaks)\n\n| hit | t (s) | kind | wave | defenders | hit-stop | peak err (s) |\n|---|---|---|---|---|---|---|\n`;
d.hits.forEach(h => md += `| ${h.i} | ${h.t.toFixed(3)} | ${h.kind} | ${h.wave} | ${h.defs} | ${Math.round(h.hs * 60)} f | ${h.pk.toFixed(4)} |\n`);
fs.writeFileSync(path.join(ROOT, 'out/key/timing.md'), md); await br.close();
