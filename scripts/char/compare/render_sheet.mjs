// Render a turnaround + expression sheet (bare, same layout as the reference sheets) from a source:
//   node render_sheet.mjs --kind wojak|npc --source old|rig|lib --out out.png [--module path.ts] [--lib /home/user/ws/shared_char]
// old : src/engine/wojakdraw.ts (the procedural drawing the client rejected)   rig : src/engine/char/pose_adapter.ts   lib : traced element JSONs (shared_char)
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW || '/opt/node-tools/node_modules/playwright');
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../..');
const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf('--' + n); return i >= 0 ? args[i + 1] : d; };
const kind = opt('kind', 'wojak'), source = opt('source', 'old'), out = opt('out', 'sheet.png');
const layout = JSON.parse(fs.readFileSync(path.join(HERE, 'layout.json'), 'utf8'));
const poses = opt('poses') ? JSON.parse(fs.readFileSync(opt('poses'), 'utf8')) : {};
const tmpdir = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'cmp-'));
const browser = await chromium.launch();
const pg = await browser.newPage();
await pg.setContent('<body></body>');
let dataUrl;
if (source === 'lib') {
  const dir = path.join(opt('lib', '/home/user/ws/shared_char'), kind);
  const idx = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8'));
  const els = {};
  for (const [id, e] of Object.entries(idx.elements)) { try { els[id] = JSON.parse(fs.readFileSync(path.join(dir, e.file), 'utf8')); } catch { /* skip */ } }
  await pg.addScriptTag({ path: path.join(HERE, 'lib_draw.js') });
  dataUrl = await pg.evaluate(([o]) => window.libSheet(o), [{ kind, layout, els, scale: idx.scale ?? 2.05, bg: '#ffffff' }]);
} else {
  const mod = opt('module', source === 'old' ? 'src/engine/wojakdraw.ts' : 'src/engine/char/pose_adapter.ts');
  const js = path.join(tmpdir, 'entry.js');
  const esb = path.join(ROOT, 'node_modules/.bin/esbuild');
  const { execFileSync } = await import('node:child_process');
  execFileSync(esb, [path.join(HERE, 'entry.ts'), '--bundle', '--format=iife', `--outfile=${js}`, `--alias:@rigmod=${path.resolve(ROOT, mod)}`, '--log-level=error'], { stdio: 'inherit' });
  await pg.addScriptTag({ path: js });
  if (source === 'rig') {
    const http = await import('node:http');
    const root = path.join(ROOT, 'public/char');
    const srv = http.createServer((req, res) => { const f = path.join(root, decodeURIComponent(req.url.split('?')[0])); try { const d = fs.readFileSync(f); res.writeHead(200, { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' }); res.end(d); } catch { res.writeHead(404, { 'Access-Control-Allow-Origin': '*' }); res.end(); } }).listen(0);
    const port = srv.address().port;
    await pg.evaluate((b) => window.initChars(b), `http://127.0.0.1:${port}`);
    srv.close();
  }
  const zoom = JSON.parse(fs.readFileSync(path.join(HERE, 'layout.json'), 'utf8')).zoomHead?.[kind] ?? 2.3;
  dataUrl = await pg.evaluate(([o]) => window.renderSheet(o), [{ kind, layout, zoomHead: zoom, bg: '#ffffff', poses }]);
}
fs.writeFileSync(out, Buffer.from(dataUrl.split(',')[1], 'base64'));
await browser.close();
fs.rmSync(tmpdir, { recursive: true, force: true });
console.log('wrote', out);
