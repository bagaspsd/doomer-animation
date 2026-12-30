// usage: node scripts/map_render1.mjs out.png lon lat zoom W H [optsJSON]
import { createRequire } from 'module'; import path from 'path'; import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [out, lon, lat, z, W, H, o] = process.argv.slice(2);
const b = await chromium.launch({ args: ['--disable-gpu'] }); const p = await b.newPage({ viewport: { width: +W, height: +H } });
p.on('pageerror', e => console.log('[err]', e.message));
await p.goto('file://' + ROOT + '/engine2/_map_test.html'); await p.waitForFunction('window.ready');
await p.evaluate(([lon, lat, z, W, H, o]) => { const c = CB2.map.project(lon, lat); renderMap({ cx: c.x, cy: c.y, z }, o, W, H); }, [+lon, +lat, +z, +W, +H, o ? JSON.parse(o) : {}]);
await p.locator('#c').screenshot({ path: out }); await b.close();
