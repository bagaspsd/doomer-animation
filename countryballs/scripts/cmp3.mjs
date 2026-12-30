// node scripts/cmp3.mjs [pairNames...] : renders our frames and builds out/cmp3/pair_<name>[_tag].png (LEFT real ref 576->1080, RIGHT our 1080x1080 square crop, no rescale) + full_<name>.png
import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url'; import { execFileSync } from 'child_process';
import { renderStills } from './stills2.mjs';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const spec = JSON.parse(fs.readFileSync(path.join(root, 'scripts/cmp3_pairs.json'), 'utf8'));
const want = process.argv.slice(2); const jobs = {}; const comp = [];
for (const [name, list] of Object.entries(spec)) {
  if (want.length && !want.some(w => name.includes(w))) continue;
  for (const it of list) { const key = name + (it.tag ? '_' + it.tag : ''); jobs[key] = it.t; comp.push([key, it.ref, it.crop ?? 420]); }
}
await renderStills(jobs);
execFileSync('python3', [path.join(root, 'scripts/cmp3_compose.py'), JSON.stringify(comp)], { stdio: 'inherit' });
