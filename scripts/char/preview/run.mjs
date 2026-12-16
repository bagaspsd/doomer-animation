// node scripts/char/preview/run.mjs --out dir --cells "wojak:captain:front,wojak:captain:34,..." [--poses poses.json]
import { createRequire } from 'node:module'; import fs from 'node:fs'; import path from 'node:path'; import http from 'node:http';
import { fileURLToPath } from 'node:url'; import { execFileSync } from 'node:child_process';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW || '/opt/node-tools/node_modules/playwright');
const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, '../../..');
const a = process.argv.slice(2); const opt = (n, d) => { const i = a.indexOf('--' + n); return i >= 0 ? a[i + 1] : d; };
const out = opt('out', 'out/char/prev'); fs.mkdirSync(out, { recursive: true });
const POSES = { front: { face: 'pill', arms: 'down', view: 'front' }, '34': { face: 'pill', arms: 'down', view: 'side34', turn: 1 }, back: { face: 'pill', arms: 'down', view: 'back', turn: 1 },
  steer: { face: 'cold', mouth: 'teeth', arms: 'down', handL: [-172, -396], handR: [172, -396], item: { kind: 'wheel', x: 0, y: -396, rot: 0.2, s: 1 }, prop: { kind: 'wheel', x: 0, y: -396, s: 1.0, rot: 0.2, front: true }, stretch: 0.6, hatLift: 0 },
  hips: { face: 'smug', arms: 'down', handL: [-112, -350], handR: [112, -350], gestL: 'hip', gestR: 'hip', hatLift: 0 },
  shout: { face: 'panic', mouth: 'scream', talk: 0.8, arms: 'up', turn: 0.5 }, smirk: { face: 'smug', mouth: 'smirk', arms: 'down', view: 'front', hatLift: 0 }, ...(opt('poses') ? JSON.parse(fs.readFileSync(opt('poses'), 'utf8')) : {}) };
const tmp = fs.mkdtempSync('/tmp/pv-'); const js = path.join(tmp, 'e.js');
execFileSync(path.join(ROOT, 'node_modules/.bin/esbuild'), [path.join(HERE, 'entry.ts'), '--bundle', '--format=iife', `--outfile=${js}`, `--alias:@scratch=${path.resolve(ROOT, opt('module', 'src/engine/char/scratch.ts'))}`, '--log-level=error'], { stdio: 'inherit' });
const b = await chromium.launch(); const pg = await b.newPage(); await pg.setContent('<body></body>'); await pg.addScriptTag({ path: js });
const root = path.join(ROOT, 'public/char');
const srv = http.createServer((req, res) => { try { const d = fs.readFileSync(path.join(root, decodeURIComponent(req.url.split('?')[0]))); res.writeHead(200, { 'Access-Control-Allow-Origin': '*', 'Content-Type': req.url.endsWith('.json') ? 'application/json' : 'application/octet-stream' }); res.end(d); } catch { res.writeHead(404); res.end(); } }).listen(0);
await new Promise((r) => srv.on('listening', r));
await pg.evaluate((base) => window.initChars(base), `http://127.0.0.1:${srv.address().port}`);
srv.close();
for (const cell of opt('cells').split(',')) {
  const [kind, cos, pose] = cell.split(':');
  const d = await pg.evaluate(([k, c, p]) => window.drawCell(k, c, p), [kind, cos, POSES[pose]]);
  fs.writeFileSync(path.join(out, `${kind}_${cos}_${pose}.png`), Buffer.from(d.split(',')[1], 'base64'));
}
await b.close(); fs.rmSync(tmp, { recursive: true, force: true }); console.log('ok');
