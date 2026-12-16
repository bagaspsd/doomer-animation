// node qa_render.mjs --module path.ts --out dir --cells "wojak:captain:front,..." [--poses extra.json] [--res 2]   (PNG only, software chromium)
import { createRequire } from 'node:module'; import fs from 'node:fs'; import path from 'node:path'; import http from 'node:http';
import { fileURLToPath } from 'node:url'; import { execFileSync } from 'node:child_process';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW || '/opt/node-tools/node_modules/playwright');
const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, '../../..');
const a = process.argv.slice(2); const opt = (n, d) => { const i = a.indexOf('--' + n); return i >= 0 ? a[i + 1] : d; };
const out = opt('out', 'out/char/qa'); fs.mkdirSync(out, { recursive: true });
const POSES = { ...JSON.parse(fs.readFileSync(path.join(HERE, 'qa_poses.json'), 'utf8')), ...(opt('poses') ? JSON.parse(fs.readFileSync(opt('poses'), 'utf8')) : {}) };
const res = Number(opt('res', 2));
const tmp = fs.mkdtempSync('/tmp/qa-'); const js = path.join(tmp, 'e.js');
execFileSync(path.join(ROOT, 'node_modules/.bin/esbuild'), [path.join(HERE, 'qa_entry.ts'), '--bundle', '--format=iife', `--outfile=${js}`, `--alias:@scratch=${path.resolve(ROOT, opt('module', 'src/engine/char/scratch.ts'))}`, '--log-level=error'], { stdio: 'inherit' });
const b = await chromium.launch(); const pg = await b.newPage(); await pg.setContent('<body></body>'); await pg.addScriptTag({ path: js });
const root = path.join(ROOT, 'public/char');
const srv = http.createServer((req, res) => { try { const d = fs.readFileSync(path.join(root, decodeURIComponent(req.url.split('?')[0]))); res.writeHead(200, { 'Access-Control-Allow-Origin': '*' }); res.end(d); } catch { res.writeHead(404); res.end(); } }).listen(0);
await new Promise((r) => srv.on('listening', r));
await pg.evaluate((base) => window.initChars(base), `http://127.0.0.1:${srv.address().port}`);
srv.close();
for (const cell of opt('cells').split(',')) {
  const [kind, cos, pose] = cell.split(':');
  if (!POSES[pose]) { console.error('unknown pose', pose); continue; }
  const d = await pg.evaluate(([k, c, p, r]) => window.drawCell(k, c, p, r), [kind, cos, POSES[pose], res]);
  fs.writeFileSync(path.join(out, `${kind}_${cos}_${pose}.png`), Buffer.from(d.split(',')[1], 'base64'));
}
await b.close(); fs.rmSync(tmp, { recursive: true, force: true }); console.log('rendered');
