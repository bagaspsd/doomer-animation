// Playwright check for engine2 ball: node scripts/ball_check.mjs [jobs.json]  -> out/ball2/*.png
import { createRequire } from 'module'; import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
const here = path.dirname(fileURLToPath(import.meta.url)); const root = path.join(here, '..');
export async function renderJobs(jobs) { // jobs: {name: job}
  const br = await chromium.launch({ args: ['--disable-gpu'] }); const pg = await br.newPage();
  const errs = []; pg.on('pageerror', e => errs.push(String(e))); pg.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await pg.goto('file://' + path.join(root, 'engine2/_ball_test.html'));
  fs.mkdirSync(path.join(root, 'out/ball2'), { recursive: true });
  for (const [name, job] of Object.entries(jobs)) {
    const url = await pg.evaluate(j => window.renderJob(j), job);
    fs.writeFileSync(path.join(root, 'out/ball2', name + '.png'), Buffer.from(url.split(',')[1], 'base64'));
  }
  await br.close(); if (errs.length) console.error('PAGE ERRORS:\n' + errs.join('\n'));
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const f = process.argv[2]; const jobs = JSON.parse(fs.readFileSync(f, 'utf8')); await renderJobs(jobs);
}
