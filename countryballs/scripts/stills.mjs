// usage: node scripts/stills.mjs [--out out/key] [--only name,name] [--times 1.2,3.4] [--list]
import fs from 'fs'; import path from 'path'; import { launch, openPage, shot, ROOT } from './cb_common.mjs';
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : (process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : true); };
const out = path.resolve(ROOT, arg('out', 'out/key')); fs.mkdirSync(out, { recursive: true });
const br = await launch(); const page = await openPage(br);
const kf = await page.evaluate(() => CB.keyframes());
if (arg('list', false)) { kf.forEach((k, i) => console.log(i + 1, k.name, k.t, k.note)); }
else if (arg('times', false)) { for (const t of String(arg('times')).split(',')) { await shot(page, parseFloat(t), path.join(out, `t_${parseFloat(t).toFixed(3)}.png`)); } }
else {
  const only = arg('only', false) ? String(arg('only')).split(',') : null; const list = [];
  for (let i = 0; i < kf.length; i++) { const k = kf[i]; const nn = String(i + 1).padStart(2, '0') + '_' + k.name; if (only && !only.some(o => nn.includes(o))) continue; await shot(page, k.t, path.join(out, nn + '.png')); list.push({ n: i + 1, file: nn + '.png', ...k }); }
  fs.writeFileSync(path.join(out, 'keyframes.json'), JSON.stringify(list, null, 1)); console.log('wrote', list.length);
}
await br.close();
