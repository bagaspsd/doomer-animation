// Costume sheet: every costume of src/films/titanic2/costumes.ts (or --keys a,b) in front + 3/4 (+back) views, drawn by the chosen module.
//   node costume_sheet.mjs --kind wojak [--module src/engine/char/pose_adapter.ts] [--keys captain,sailor] --out dir
// Writes dir/cell_<key>_<view>.png (1024 transparent); costume_sheet.py composes them with the bare reference silhouette as a fit guide.
import { createRequire } from 'node:module';
import fs from 'node:fs'; import path from 'node:path';
import { fileURLToPath } from 'node:url'; import { execFileSync } from 'node:child_process';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW || '/opt/node-tools/node_modules/playwright');
const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, '../../..');
const args = process.argv.slice(2); const opt = (n, d) => { const i = args.indexOf('--' + n); return i >= 0 ? args[i + 1] : d; };
const kind = opt('kind', 'wojak'), out = opt('out', 'costumes'), mod = opt('module', 'src/engine/wojakdraw.ts');
fs.mkdirSync(out, { recursive: true });
const tmp = fs.mkdtempSync('/tmp/cs-'); const js = path.join(tmp, 'c.js');
execFileSync(path.join(ROOT, 'node_modules/.bin/esbuild'), [path.join(HERE, 'costume_entry.ts'), '--bundle', '--format=iife', `--outfile=${js}`, `--alias:@rigmod=${path.resolve(ROOT, mod)}`, '--log-level=error'], { stdio: 'inherit' });
const b = await chromium.launch(); const pg = await b.newPage(); await pg.setContent('<body></body>'); await pg.addScriptTag({ path: js });
const keys = opt('keys') ? opt('keys').split(',') : await pg.evaluate(() => window.costumeKeys());
const views = { front: { face: 'pill', arms: 'down', view: 'front' }, side34: { face: 'pill', arms: 'down', view: 'side34', turn: 1 }, back: { face: 'pill', arms: 'down', view: 'back', turn: 1 } };
for (const k of keys) for (const [v, pose] of Object.entries(views)) {
  const d = await pg.evaluate(([k, kind, pose]) => window.drawCell(k, kind, pose), [k, kind, pose]);
  fs.writeFileSync(path.join(out, `cell_${k}_${v}.png`), Buffer.from(d.split(',')[1], 'base64'));
}
fs.writeFileSync(path.join(out, 'keys.json'), JSON.stringify(keys));
await b.close(); fs.rmSync(tmp, { recursive: true, force: true }); console.log('cells', keys.length * 3);
