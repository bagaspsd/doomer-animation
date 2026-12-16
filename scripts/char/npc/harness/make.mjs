// node make.mjs <outdir> : bundles harness + data into out/index.html
import fs from 'node:fs'; import path from 'node:path'; import { build } from 'esbuild';
const root = path.resolve(import.meta.dirname, '../../../..');
const out = process.argv[2]; fs.mkdirSync(out, { recursive: true });
const L = path.join(root, 'public/char/layers/'); const idx = JSON.parse(fs.readFileSync(L + 'index.json'));
const elements = {}; for (const [id, m] of Object.entries(idx.elements)) elements[id] = JSON.parse(fs.readFileSync(L + m.file));
const SH = process.env.SHARED ?? '/home/user/ws/shared_char/npc/'; const sheet = {};
for (const f of fs.readdirSync(SH)) if (/^(head|body)_(front|34|back)\.json$/.test(f)) sheet[f.replace('.json', '')] = JSON.parse(fs.readFileSync(SH + f));
const data = { index: idx, elements, presets: JSON.parse(fs.readFileSync(L + 'historical.json')).presets, sheet };
const r = await build({ entryPoints: [path.join(root, 'scripts/char/npc/harness/entry.ts')], bundle: true, write: false, format: 'iife', define: { DATA: JSON.stringify(data) } });
fs.writeFileSync(path.join(out, 'index.html'), `<html><body style="margin:0"><canvas id="c" width="2520" height="${process.env.H ?? 3120}"></canvas><script>${r.outputFiles[0].text}</script><script>location.hash==='#api'?window.runApi():window.run(location.hash.slice(1)||'grid')</script></body></html>`);
