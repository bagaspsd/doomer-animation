// node scripts/gate/snapcheck.mjs  -> per-sequence worst per-frame jumps (px for hand targets / body params, rad for angles)
import { createRequire } from 'node:module'; import fs from 'node:fs'; import path from 'node:path'; import http from 'node:http';
import { fileURLToPath } from 'node:url'; import { execFileSync } from 'node:child_process';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW || '/opt/node-tools/node_modules/playwright');
const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, '../..');
const tmp = fs.mkdtempSync('/tmp/gate-'); const js = path.join(tmp, 'e.js');
execFileSync(path.join(ROOT, 'node_modules/.bin/esbuild'), [path.join(HERE, 'cast_entry.ts'), '--bundle', '--format=iife', `--outfile=${js}`, '--log-level=error'], { stdio: 'inherit' });
const b = await chromium.launch(); const pg = await b.newPage(); await pg.setContent('<body></body>'); await pg.addScriptTag({ path: js });
pg.on('pageerror', (e) => console.log('PAGEERR', e.message));
const root = path.join(ROOT, 'public/char');
const srv = http.createServer((req, res) => { try { const d = fs.readFileSync(path.join(root, decodeURIComponent(req.url.split('?')[0]))); res.writeHead(200, { 'Access-Control-Allow-Origin': '*' }); res.end(d); } catch { res.writeHead(404); res.end(); } }).listen(0);
await new Promise((r) => srv.on('listening', r));
await pg.evaluate((base) => window.initChars(base), `http://127.0.0.1:${srv.address().port}`); srv.close();
const out = [];
for (const [n, t0, d] of [['SLAM', 0, 4], ['LIFT', 0, 6.4], ['SACK', 0, 4.4]]) out.push(n + ' ' + await pg.evaluate(([a, b2, c]) => window.snapCheck(a, b2, c), [n, t0, d]));
fs.mkdirSync(path.join(ROOT, 'out/gate'), { recursive: true }); fs.writeFileSync(path.join(ROOT, 'out/gate/snapcheck.txt'), out.join('\n')); console.log(out.join('\n'));
await b.close(); fs.rmSync(tmp, { recursive: true, force: true });
