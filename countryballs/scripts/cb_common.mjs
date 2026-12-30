import { createRequire } from 'module';
import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const require = createRequire('/home/user/doomer-animation/');
export const { chromium } = require('playwright');
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const J = f => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'));
export function loadData() {
  const vp = path.join(ROOT, 'assets/voice/manifest.json');
  return { episode: J('config/episode_indonesia.json'), style: J('config/style_guide.json'), beats: J('config/beats.json'), dialogue: J('config/dialogue.json'), voice: fs.existsSync(vp) ? J('assets/voice/manifest.json') : [] };
}
export async function openPage(browser) {
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
  page.on('pageerror', e => console.error('PAGEERROR', e.message)); page.on('console', m => { if (m.type() === 'error') console.error('CONSOLE', m.text()); });
  await page.addInitScript(`window.__CB_DATA=${JSON.stringify(loadData())}`);
  await page.goto('file://' + path.join(ROOT, 'engine/index.html'));
  await page.evaluate(async () => { await document.fonts.load('900 74px "Archivo Black"'); await document.fonts.ready; CB.init(window.__CB_DATA); });
  return page;
}
export const launch = () => chromium.launch({ args: ['--disable-gpu', '--use-gl=swiftshader'] });
export async function shot(page, t, file) {
  const b64 = await page.evaluate((t) => { CB.renderFrame(t); return CB.canvas.toDataURL('image/png').split(',')[1]; }, t);
  fs.writeFileSync(file, Buffer.from(b64, 'base64'));
}
