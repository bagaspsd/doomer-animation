import { createRequire } from 'node:module'; import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW || '/opt/node-tools/node_modules/playwright');
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../..');
const out = process.argv[2]; fs.mkdirSync(out, { recursive: true });
const tmp = fs.mkdtempSync('/tmp/hv-'); const js = path.join(tmp, 'e.js');
execFileSync(path.join(ROOT, 'node_modules/.bin/esbuild'), [path.join(ROOT, 'scripts/char/preview_hands/entry.ts'), '--bundle', '--format=iife', `--outfile=${js}`, '--log-level=error'], { stdio: 'inherit' });
const b = await chromium.launch(); const pg = await b.newPage(); await pg.setContent('<body></body>'); await pg.addScriptTag({ path: js });
const specs = JSON.parse(process.argv[3]); // [name,[kind,side,gest,view,sleeve,rot]]
for (const [name, a] of specs) { const d = await pg.evaluate((a) => window.cell(...a), a); fs.writeFileSync(path.join(out, name + '.png'), Buffer.from(d.split(',')[1], 'base64')); }
await b.close(); fs.rmSync(tmp, { recursive: true, force: true });
