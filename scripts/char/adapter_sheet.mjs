// usage: node scripts/char/adapter_sheet.mjs rows.json out.png   (needs: npx esbuild bundle -> out/char/adapter.js)
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW || 'playwright');
const rows = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const b = await chromium.launch();
const pg = await b.newPage();
const errs = [];
pg.on('pageerror', (e) => errs.push(String(e)));
await pg.setContent('<canvas id="c"></canvas>');
await pg.addScriptTag({ path: 'out/char/adapter.js' });
await pg.evaluate((r) => window.drawRows(r, 300, 6), rows);
const d = await pg.evaluate(() => document.getElementById('c').toDataURL('image/png'));
fs.writeFileSync(process.argv[3], Buffer.from(d.split(',')[1], 'base64'));
await b.close();
if (errs.length) { console.error(errs.join('\n')); process.exit(1); }
