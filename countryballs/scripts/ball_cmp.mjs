// node scripts/ball_cmp.mjs scripts/ball_cmp_jobs.json [name...]  -> out/ball2/cmp_<name>.png (ref crop LEFT, ours RIGHT, same size)
import fs from 'fs'; import path from 'path'; import { execFileSync } from 'child_process'; import { fileURLToPath } from 'url';
import { renderJobs } from './ball_check.mjs';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const jobs = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')); const only = process.argv.slice(3);
const render = {};
for (const [n, j] of Object.entries(jobs)) { if (only.length && !only.includes(n)) continue; const [x, y, w, h] = j.crop; render['_r_' + n] = { w, h, S: j.S || 3, crop: [x, y], ocean: j.ocean, bg: j.bg, items: j.items }; }
await renderJobs(render);
for (const [n, j] of Object.entries(jobs)) {
  if (only.length && !only.includes(n)) continue;
  execFileSync('python3', ['-I', path.join(root, 'scripts/ball_cmp_compose.py'), path.join(root, 'assets/references', j.ref), path.join(root, 'out/ball2/_r_' + n + '.png'), path.join(root, 'out/ball2/cmp_' + n + '.png'), String(j.crop[0]), String(j.crop[1]), String(j.crop[2]), String(j.crop[3]), String(j.S || 3)]);
}
