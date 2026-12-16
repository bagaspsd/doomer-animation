// Steps render (chunked, resumable), check (black-frame scan) and mux (picture + mix.wav -> final mp4).
// Software GL only. Chunks of --chunk frames (default 240 = 4 s at 60 fps) are rendered one after another into
// out/<film>/picture_parts/NNNNN.mp4 with an .ok marker; a re-run skips finished chunks, so a crash or a closed window costs one chunk.
// The bundle is built once. A chunk that fails is retried twice (second time with concurrency 1). Parts are discarded when the film's code/data changed.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { bundle } from '@remotion/bundler';
import { renderMedia, selectComposition } from '@remotion/renderer';
import { P, ROOT, loadState, readJson, exists, mkdir, log, warn, die, run, renderEnv, markStep, ffmpeg, rel, duration } from './lib/common.mjs';

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.(ts|tsx|json|mjs)$/.test(e.name)) out.push(p);
  }
  return out;
}
/** a hash of everything that decides the picture: the film's folder, the engine, the template runtime, the voice-derived words */
export function contentSig(s, extra = '') {
  const h = crypto.createHash('sha1');
  for (const f of [...walk(s.srcDir), ...walk(P('src/engine')), ...walk(P('template')), P('src/Captions.tsx'), P('src/Film.tsx')].sort()) if (fs.existsSync(f)) h.update(f).update(fs.readFileSync(f));
  return h.update(extra).digest('hex').slice(0, 12);
}

export async function renderStep(s, o = {}) {
  const st = loadState(s).steps.qa;
  if (!o['ignore-qa'] && !o.force && st?.verdict === 'FAIL') die('the last test-clip QA is FAIL: fix it, re-run testclip + qa, or pass --ignore-qa');
  if (!st && !o['ignore-qa'] && process.env.AH_PACKAGED !== '1') warn('no QA verdict on record (testclip + qa not run)');
  process.env.REMOTION_GL = process.env.REMOTION_GL || 'swangle';
  const quality = Number(o.quality ?? 1);
  const scale = Number(o.scale ?? 1);
  const chunk = Number(o.chunk ?? 240);
  const conc = Number(o.concurrency ?? Math.max(1, Math.min(4, Math.floor(os.cpus().length / 2))));
  mkdir(s.outDir);
  const limit = o.limit ? Number(o.limit) : 0; // test hook: render only the first <limit> frames
  const sig = contentSig(s, JSON.stringify([quality, scale, limit]));
  const sigFile = path.join(s.paths.parts, 'sig.txt');
  if (exists(s.paths.parts) && (!exists(sigFile) || fs.readFileSync(sigFile, 'utf8') !== sig)) {
    log('render: the film changed since the last chunks were made: discarding them');
    fs.rmSync(s.paths.parts, { recursive: true, force: true });
  }
  mkdir(s.paths.parts);
  fs.writeFileSync(sigFile, sig);
  const inputProps = { film: s.comp, quality, scale, captions: !o.nocaps, audio: false };
  const serveUrl = await bundle({ entryPoint: P('src/index.ts'), publicDir: P('public') });
  const chromiumOptions = { gl: process.env.REMOTION_GL };
  const browserExecutable = process.env.REMOTION_BROWSER || null;
  const comp = await selectComposition({ serveUrl, id: s.comp, inputProps, chromiumOptions, browserExecutable });
  const N = limit ? Math.min(limit, comp.durationInFrames) : comp.durationInFrames;
  const parts = [];
  const t0 = Date.now();
  for (let a = 0; a < N; a += chunk) {
    const b = Math.min(N - 1, a + chunk - 1);
    const f = path.join(s.paths.parts, String(a).padStart(5, '0') + '.mp4');
    parts.push(f);
    if (exists(f + '.ok')) continue;
    let done = false;
    for (let attempt = 0; attempt < 3 && !done; attempt++) {
      try {
        await renderMedia({ serveUrl, composition: comp, codec: 'h264', crf: 16, outputLocation: f, inputProps, chromiumOptions, browserExecutable, concurrency: attempt === 0 ? conc : 1, timeoutInMilliseconds: 240000, frameRange: [a, b] });
        fs.writeFileSync(f + '.ok', '');
        done = true;
      } catch (e) {
        warn(`chunk ${a}-${b} attempt ${attempt + 1} failed: ${String(e.message ?? e).split('\n')[0]}`);
      }
    }
    if (!done) die(`chunk ${a}-${b} failed 3 times: stopping (run render again to resume from here)`);
    const doneN = parts.filter((p) => exists(p + '.ok')).length;
    log(`render: chunk ${doneN}/${Math.ceil(N / chunk)} (${a}-${b}) ok, ${((Date.now() - t0) / 1000).toFixed(0)} s so far`);
  }
  const list = path.join(s.paths.parts, 'list.txt');
  fs.writeFileSync(list, parts.map((p) => `file '${p.replace(/\\/g, '/')}'`).join('\n'));
  ffmpeg(['-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', s.paths.picture]);
  log(`render: ${N} frames -> ${rel(s.paths.picture)} (${duration(s.paths.picture).toFixed(2)} s)`);
  markStep(s, 'render', { frames: N, chunks: parts.length, quality, scale, sig });
}

export async function checkStep(s) {
  if (!exists(s.paths.picture)) die('no picture yet: run render first');
  const code = await run(process.execPath, [P('scripts/check-frames.mjs'), s.paths.picture]);
  markStep(s, 'check', { ok: code === 0 });
  if (code !== 0) die('black or unreadable frames found: delete the bad chunks in ' + rel(s.paths.parts) + ' (their .ok files) and run render again');
}

export async function muxStep(s, o = {}) {
  if (!exists(s.paths.picture)) die('no picture yet: run render first');
  const mix = exists(s.paths.mix) ? s.paths.mix : exists(s.paths.mixOut) ? s.paths.mixOut : exists(path.join(ROOT, 'mix.wav')) ? path.join(ROOT, 'mix.wav') : null;
  if (!mix) die('no mix.wav (run the audio step)');
  const fps = s.deliver?.fps;
  const vf = fps && fps !== s.fps ? ['-vf', `fps=${fps}`, '-c:v', 'libx264', '-crf', '16', '-pix_fmt', 'yuv420p'] : ['-c:v', 'copy'];
  ffmpeg(['-i', s.paths.picture, '-i', mix, '-map', '0:v', '-map', '1:a', ...vf, '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', '-shortest', s.paths.final]);
  log(`mux: ${rel(s.paths.final)} ${duration(s.paths.final).toFixed(2)} s (${fps && fps !== s.fps ? 're-encoded to ' + fps + ' fps' : 'picture stream copied'}, audio ${rel(mix)})`);
  markStep(s, 'mux', { final: rel(s.paths.final) });
  void o;
}
