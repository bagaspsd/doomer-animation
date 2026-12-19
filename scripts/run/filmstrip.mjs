// node scripts/run/filmstrip.mjs --out dir --ts0 0 --dur 4 [--step 2] [--crop x,y,w,h,sc] [--ids dutch,traveler,british]
// renders the reference sequence (RUN_SEQ) frame by frame (60 fps, every --step-th frame) as PNG strips; montage with python (see handoff)
import { createRequire } from 'node:module'; import fs from 'node:fs'; import path from 'node:path'; import http from 'node:http';
import { fileURLToPath } from 'node:url'; import { execFileSync } from 'node:child_process';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW || '/opt/node-tools/node_modules/playwright');
const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, '../..');
const a = process.argv.slice(2); const opt = (n, d) => { const i = a.indexOf('--' + n); return i >= 0 ? a[i + 1] : d; };
const out = opt('out', 'out/run/strip2d'); fs.mkdirSync(out, { recursive: true });
const ts0 = +opt('ts0', 0), dur = +opt('dur', 4), step = +opt('step', 2), crop = opt('crop', '192,150,640,640,0.3').split(',').map(Number), ids = opt('ids', 'dutch,traveler,british').split(',');
const tmp = fs.mkdtempSync('/tmp/run-'); const js = path.join(tmp, 'e.js');
execFileSync(path.join(ROOT, 'node_modules/.bin/esbuild'), [path.join(HERE, 'cast_entry.ts'), '--bundle', '--format=iife', `--outfile=${js}`, '--log-level=error'], { stdio: 'inherit' });
const b = await chromium.launch(); const pg = await b.newPage(); await pg.setContent('<body></body>'); await pg.addScriptTag({ path: js });
pg.on('pageerror', (e) => console.log('PAGEERR', e.message));
const root = path.join(ROOT, 'public/char');
const srv = http.createServer((req, res) => { try { const d = fs.readFileSync(path.join(root, decodeURIComponent(req.url.split('?')[0]))); res.writeHead(200, { 'Access-Control-Allow-Origin': '*', 'Content-Type': req.url.endsWith('.json') ? 'application/json' : 'application/octet-stream' }); res.end(d); } catch { res.writeHead(404); res.end(); } }).listen(0);
await new Promise((r) => srv.on('listening', r));
await pg.evaluate((base) => window.initChars(base), `http://127.0.0.1:${srv.address().port}`); srv.close();
const n = Math.round(dur * 60 / step);
for (let i = 0; i < n; i++) {
  const ts = ts0 + (i * step) / 60;
  const d = await pg.evaluate(([t, o]) => window.drawSeqFrame(t, o), [ts, { x: crop[0], y: crop[1], w: crop[2], h: crop[3], sc: crop[4], ids }]);
  fs.writeFileSync(path.join(out, `s${String(i).padStart(3, '0')}.png`), Buffer.from(d.split(',')[1], 'base64'));
}
await b.close(); fs.rmSync(tmp, { recursive: true, force: true }); console.log('frames', n);
