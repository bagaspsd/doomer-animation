// usage: node scripts/render.mjs --from 24 --to 34 --out out/t10_v.mp4   (seconds; 60 fps; video only, audio is muxed separately)
import { spawn } from 'child_process'; import path from 'path'; import fs from 'fs';
import { launch, openPage, ROOT } from './cb_common.mjs';
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const FPS = 60, t0 = parseFloat(arg('from', 0)), t1 = parseFloat(arg('to', 62));
const out = path.resolve(ROOT, arg('out', 'out/render.mp4')); fs.mkdirSync(path.dirname(out), { recursive: true });
const f0 = Math.round(t0 * FPS), f1 = Math.round(t1 * FPS);
const br = await launch(); const page = await openPage(br);
const ff = spawn('ffmpeg', ['-y', '-v', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'png', '-i', '-', '-c:v', 'libx264', '-crf', '16', '-pix_fmt', 'yuv420p', '-r', String(FPS), out], { stdio: ['pipe', 'inherit', 'inherit'] });
for (let f = f0; f < f1; f++) {
  const b64 = await page.evaluate((t) => { CB.renderFrame(t); return CB.canvas.toDataURL('image/png').split(',')[1]; }, f / FPS);
  if (!ff.stdin.write(Buffer.from(b64, 'base64'))) await new Promise(r => ff.stdin.once('drain', r));
  if ((f - f0) % 60 === 0) console.log('frame', f - f0, '/', f1 - f0);
}
ff.stdin.end(); await new Promise(r => ff.on('close', r)); await br.close(); console.log('done', out);
