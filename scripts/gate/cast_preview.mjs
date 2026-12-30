// node scripts/run/cast_preview.mjs --out dir --cells "id:move:view:face[:k]" ... | --json file [{name,id,move,o,raw}] [--dots] [--anchors]
import { createRequire } from 'node:module'; import fs from 'node:fs'; import path from 'node:path'; import http from 'node:http';
import { fileURLToPath } from 'node:url'; import { execFileSync } from 'node:child_process';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW || '/opt/node-tools/node_modules/playwright');
const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, '../..');
const a = process.argv.slice(2); const opt = (n, d) => { const i = a.indexOf('--' + n); return i >= 0 ? a[i + 1] : d; };
const out = opt('out', 'out/gate/prev'); fs.mkdirSync(out, { recursive: true });
const tmp = fs.mkdtempSync('/tmp/run-'); const js = path.join(tmp, 'e.js');
execFileSync(path.join(ROOT, 'node_modules/.bin/esbuild'), [path.join(HERE, 'cast_entry.ts'), '--bundle', '--format=iife', `--outfile=${js}`, '--log-level=error'], { stdio: 'inherit' });
const b = await chromium.launch(); const pg = await b.newPage(); await pg.setContent('<body></body>'); await pg.addScriptTag({ path: js });
pg.on('pageerror', (e) => console.log('PAGEERR', e.message)); pg.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text()); });
const root = path.join(ROOT, 'public/char');
const srv = http.createServer((req, res) => { try { const d = fs.readFileSync(path.join(root, decodeURIComponent(req.url.split('?')[0]))); res.writeHead(200, { 'Access-Control-Allow-Origin': '*', 'Content-Type': req.url.endsWith('.json') ? 'application/json' : 'application/octet-stream' }); res.end(d); } catch { res.writeHead(404); res.end(); } }).listen(0);
await new Promise((r) => srv.on('listening', r));
await pg.evaluate((base) => window.initChars(base), `http://127.0.0.1:${srv.address().port}`);
srv.close();
if (a.includes('--anchors')) console.log(await pg.evaluate(() => window.anchors()));
const cells = opt('json') ? JSON.parse(fs.readFileSync(opt('json'), 'utf8')) : opt('cells').split(',').map((s) => { const [id, move, view, face, k, flash] = s.split(':'); return { name: s.replace(/:/g, '_'), id, move, o: { view: view || 'front', face: face || 'neutral', k: k === undefined || k === '' ? 1 : +k, flash: flash ? +flash : 0, t: 1.3, facing: 1 } }; });
for (const c of cells) {
  const d = await pg.evaluate(([i, m, o, r, d]) => window.drawCell(i, m, o, r, d), [c.id, c.move, c.o || {}, c.raw || null, a.includes('--dots')]);
  if (a.includes('--dots')) console.log(c.name, await pg.evaluate(() => window.lastOut));
  fs.writeFileSync(path.join(out, `${c.name}.png`), Buffer.from(d.split(',')[1], 'base64'));
}
await b.close(); fs.rmSync(tmp, { recursive: true, force: true }); console.log('ok');
