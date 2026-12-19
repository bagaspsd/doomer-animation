// node scripts/run/gestrip.mjs --out out/run/gest   : hand-shape morph rows (gesture weights blend through blendPose, 9 frames each, close-up of the hands)
import { createRequire } from 'node:module'; import fs from 'node:fs'; import path from 'node:path'; import http from 'node:http';
import { fileURLToPath } from 'node:url'; import { execFileSync } from 'node:child_process';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW || '/opt/node-tools/node_modules/playwright');
const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, '../..');
const a = process.argv.slice(2); const opt = (n, d) => { const i = a.indexOf('--' + n); return i >= 0 ? a[i + 1] : d; };
const out = opt('out', 'out/run/gest'); fs.mkdirSync(out, { recursive: true });
const tmp = fs.mkdtempSync('/tmp/run-'); const js = path.join(tmp, 'e.js');
execFileSync(path.join(ROOT, 'node_modules/.bin/esbuild'), [path.join(HERE, 'cast_entry.ts'), '--bundle', '--format=iife', `--outfile=${js}`, '--log-level=error'], { stdio: 'inherit' });
const b = await chromium.launch(); const pg = await b.newPage(); await pg.setContent('<body></body>'); await pg.addScriptTag({ path: js });
pg.on('pageerror', (e) => console.log('PAGEERR', e.message));
const srv = http.createServer((req, res) => { try { const d = fs.readFileSync(path.join(ROOT, 'public/char', decodeURIComponent(req.url.split('?')[0]))); res.writeHead(200, { 'Access-Control-Allow-Origin': '*' }); res.end(d); } catch { res.writeHead(404); res.end(); } }).listen(0);
await new Promise((r) => srv.on('listening', r));
await pg.evaluate((base) => window.initChars(base), `http://127.0.0.1:${srv.address().port}`); srv.close();
const T = { t: 1.3, blink: false, breathe: false };
const rows = [
  ['relax_to_cup', 'traveler', ['stand', T], ['hold', { ...T, k: 1 }], [262, 400, 500, 300]],
  ['cup_to_point_flat', 'traveler', ['hold', { ...T, k: 1 }], ['tap', { ...T, k: 1 }], [262, 400, 500, 300]],
  ['point_to_open_wave', 'traveler', ['tap', { ...T, k: 1 }], ['wave', { ...T, k: 1 }], [262, 150, 500, 600]],
  ['relax_to_flat_table', 'dutch', ['stand', T], ['slide', { ...T, k: 0, dir: 1 }], [262, 600, 500, 300]],
  ['flat_to_grip_stamp', 'dutch', ['slide', { ...T, k: 0, dir: 1 }], ['stamp', { ...T, k: 0 }], [262, 450, 500, 400]],
  ['grip_to_fist_smug', 'dutch', ['stamp', { ...T, k: 1 }], ['smug', T], [262, 450, 500, 400]],
  ['fist_to_open_shock', 'british', ['smug', T], ['shock', { ...T, tau: 1 }], [262, 350, 500, 450]],
  ['open_to_grip_hip_triumph', 'british', ['shock', { ...T, tau: 1 }], ['triumph', { ...T, k: 1 }], [262, 250, 500, 600]],
];
for (const [name, id, A, B, [x, y, w, h]] of rows) {
  fs.mkdirSync(path.join(out, name), { recursive: true });
  for (let i = 0; i < 9; i++) {
    const d = await pg.evaluate(([id, A, B, k, o]) => window.drawBlendFrame(id, A, B, k, o), [id, A, B, i / 8, { x, y, w, h, sc: 0.45 }]);
    fs.writeFileSync(path.join(out, name, `s${String(i).padStart(3, '0')}.png`), Buffer.from(d.split(',')[1], 'base64'));
  }
}
await b.close(); fs.rmSync(tmp, { recursive: true, force: true }); console.log('ok');
