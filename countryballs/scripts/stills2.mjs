// Render slice stills.  node scripts/stills2.mjs name=t[,name=t...] [--dir out/cmp3] [--beats]   (t in seconds, or  bK = beat K, optional +Nf frames)
// writes <dir>/full_<name>.png (1080x1920).  Playwright chromium, one browser.
import { createRequire } from 'module'; import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const P = 0.4617;
export function parseT(s) { const m = /^b([\d.]+)(?:\+(\d+)f)?$/.exec(s); if (m) return Math.round(+m[1] * P * 30) / 30 + (m[2] ? +m[2] / 30 : 0) + 1e-4; return +s; }
export async function renderStills(jobs, dir = path.join(root, 'out/cmp3')) {
  fs.mkdirSync(dir, { recursive: true });
  const br = await chromium.launch({ args: ['--disable-gpu'] }); const pg = await br.newPage({ viewport: { width: 1080, height: 1920 } });
  const errs = []; pg.on('pageerror', e => errs.push(String(e))); pg.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await pg.goto('file://' + path.join(root, 'engine2/index.html'));
  await pg.waitForFunction('window.sceneReady === true', null, { timeout: 120000 });
  for (const [name, t] of Object.entries(jobs)) {
    const url = await pg.evaluate(t => window.renderAt(t), parseT(String(t)));
    fs.writeFileSync(path.join(dir, 'full_' + name + '.png'), Buffer.from(url.split(',')[1], 'base64'));
  }
  await br.close(); if (errs.length) console.error('PAGE ERRORS:\n' + [...new Set(errs)].join('\n'));
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const jobs = {}; let dir;
  const a = process.argv.slice(2);
  for (let i = 0; i < a.length; i++) { if (a[i] === '--dir') dir = a[++i]; else { const [n, t] = a[i].split('='); jobs[n] = t; } }
  await renderStills(jobs, dir);
}
