// Renders every FX/UI test case of engine2/_fx_test.html with Playwright chromium into out/fx2/our_<case>.png, then runs scripts/fx_compose.py (ref crop LEFT | ours RIGHT).
import { createRequire } from 'module'; import fs from 'fs'; import path from 'path'; import { execSync } from 'child_process';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const out = path.join(root, 'out/fx2'); fs.mkdirSync(out, { recursive: true });
const only = process.argv.slice(2);
const b = await chromium.launch({ args: ['--disable-gpu', '--allow-file-access-from-files'] });
const p = await b.newPage({ viewport: { width: 1100, height: 1100 } });
p.on('console', (m) => { if (m.type() !== 'log') console.log('[page]', m.text()); }); p.on('pageerror', (e) => console.log('[pageerror]', e.message));
await p.goto('file://' + path.join(root, 'engine2/_fx_test.html'));
const names = await p.evaluate(() => Object.keys(CASES));
for (const n of names) {
  if (only.length && !only.includes(n)) continue;
  const need = await p.evaluate((n) => CASES[n].needImg || null, n);
  if (need) { const f = path.join(root, 'assets/references', need.slice(0, 3), need.slice(3).padStart(4, '0') + '.png'); const url = 'data:image/png;base64,' + fs.readFileSync(f).toString('base64'); await p.evaluate(([a, u]) => loadImg(a, u), [need, url]); }
  const d = await p.evaluate((n) => renderCase(n), n);
  fs.writeFileSync(path.join(out, 'our_' + n + '.png'), Buffer.from(d.split(',')[1], 'base64')); console.log('rendered', n);
}
await b.close();
execSync('python3 ' + path.join(root, 'scripts/fx_compose.py') + ' ' + only.join(' '), { stdio: 'inherit' });
