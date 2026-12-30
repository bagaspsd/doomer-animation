// Renders map-only PNGs to out/map2/ (Playwright chromium).  node scripts/map_check.mjs
import { createRequire } from 'module'; import path from 'path'; import fs from 'fs'; import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'); const OUT = path.join(ROOT, 'out/map2'); fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ args: ['--disable-gpu'] }); const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
page.on('console', m => console.log('[page]', m.text())); page.on('pageerror', e => console.log('[err]', e.message));
await page.goto('file://' + path.join(ROOT, 'engine2/_map_test.html')); await page.waitForFunction('window.ready');
const P = (lon, lat) => page.evaluate(([a, b]) => CB2.map.project(a, b), [lon, lat]);
const shots = process.argv[2] ? JSON.parse(process.argv[2]) : null;
// framings: [name, lon, lat, zoom, opts, W, H]
const list = [
  ['peninsula_sumatra_mod', 102, 3, 1.0, { era: 'modern' }], ['peninsula_zoom15', 102, 4, 1.5, { era: 'modern' }], ['java_sumatra_close', 106, -5, 1.6, { era: 'modern' }],
  ['sulawesi_kalimantan', 117, -1, 1.0, { era: 'modern' }], ['archipelago_wide', 118, -2, 0.55, { era: 'modern' }], ['archipelago_06', 112, -3, 0.6, { era: 'modern' }],
  ['colonial_peninsula', 108, 2, 0.8, { era: 'colonial1900' }], ['colonial_wide', 112, -1, 0.55, { era: 'colonial1900' }], ['wwii_wide', 112, -1, 0.55, { era: 'wwii1942' }],
  ['power_red', 102, 3, 1.0, { era: 'modern', recolor: { indonesia: '#E3283A' } }], ['zoom21_islets', 104.5, 1.3, 2.1, { era: 'modern' }], ['zoom2_borneo', 114, 1, 2.0, { era: 'modern' }],
];
for (const [name, lon, lat, z, opts, W, H] of list) { const c = await P(lon, lat); await page.evaluate(([cam, o, W, H]) => renderMap(cam, o, W, H), [{ cx: c.x, cy: c.y, z }, opts, W || 1080, H || 1920]); await page.locator('#c').screenshot({ path: path.join(OUT, name + '.png') }); console.log('wrote', name); }
await browser.close();
