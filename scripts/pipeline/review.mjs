// Steps stills (one frame per shot -> contact sheet) and testclip (a 5-10 s render with the mix, the unit the director reviews).
import fs from 'node:fs';
import path from 'node:path';
import { P, readJson, exists, mkdir, log, warn, die, run, python, renderEnv, markStep, rel, ffmpeg, mtime, duration } from './lib/common.mjs';

const nodeBin = process.execPath;

export async function stillsStep(s, o = {}) {
  const plan = readJson(s.paths.plan);
  const scale = o.scale ?? 0.5;
  const max = +(o.max ?? 24);
  // a hand-made film has its own shots: sample the beats instead of the (advisory) plan
  let shots = s.mode === 'hand' ? readJson(s.paths.beats, []).map((b) => ({ a: b.t0, b: Math.min(b.t1, b.t0 + 2) })) : plan.shots;
  if (!shots.length) shots = plan.shots;
  if (shots.length > max) shots = shots.filter((_, i) => i % Math.ceil(shots.length / max) === 0);
  // the middle of each shot, at 60 fps, kept off the very first/last frame
  const frames = [...new Set(shots.map((x) => Math.round(((x.a + x.b) / 2) * 60)))];
  fs.rmSync(s.paths.stills, { recursive: true, force: true });
  mkdir(s.paths.stills);
  const code = await run(nodeBin, [P('scripts/stills.mjs'), ...frames.map(String), '--id', s.comp, '--scale', String(scale), '--out', s.paths.stills], { env: renderEnv(), quiet: !o.verbose });
  if (code !== 0) die('stills failed (run with --verbose for the renderer output)');
  const sheet = path.join(s.build, 'stills_sheet.jpg');
  const c2 = await run(python(), [P('scripts/sheet.py'), s.paths.stills, sheet, String(o.cols ?? 6), String(o.cell ?? 260)], { quiet: true });
  if (c2 !== 0) warn('contact sheet failed');
  log(`stills: ${frames.length} frames (scale ${scale}) -> ${rel(s.paths.stills)}, sheet ${rel(sheet)}`);
  markStep(s, 'stills', { frames: frames.length, sheet: rel(sheet) });
}

export function testWindow(s, o) {
  const dur = +(readJson(s.paths.words).at(-1).e + 0.45).toFixed(2);
  let from = o.from !== undefined ? +o.from : s.qa?.testClip?.from ?? 0;
  let to = o.to !== undefined ? +o.to : s.qa?.testClip?.to ?? from + 8;
  to = Math.min(to, dur);
  from = Math.max(0, Math.min(from, to - 1));
  if (to - from > 12) warn(`test clip is ${(to - from).toFixed(1)} s: 5-10 s is the unit the director reviews`);
  return { from, to, dur };
}

export async function testclipStep(s, o = {}) {
  const { from, to } = testWindow(s, o);
  mkdir(s.paths.test);
  const f0 = Math.round(from * 60);
  const f1 = Math.round(to * 60) - 1;
  const name = 'testclip_picture';
  const q = o.quality ?? 1;
  const scale = o.scale ?? 1;
  const code = await run(nodeBin, [P('scripts/render.mjs'), '--id', s.comp, '--film', s.film, '--name', name, '--from', String(f0), '--to', String(f1), '--quality', String(q), '--scale', String(scale), '--concurrency', String(o.concurrency ?? 2)], { env: renderEnv() });
  if (code !== 0) die('test clip render failed');
  const pic = path.join(s.outDir, `${name}.mp4`);
  const out = path.join(s.paths.test, 'test.mp4');
  if (exists(s.paths.mix)) {
    ffmpeg(['-i', pic, '-ss', String(from), '-t', String(to - from), '-i', s.paths.mix, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k', '-shortest', out]);
  } else {
    warn('no mix.wav yet: the test clip is silent');
    fs.copyFileSync(pic, out);
  }
  fs.writeFileSync(path.join(s.paths.test, 'window.json'), JSON.stringify({ from, to, quality: q, scale }));
  log(`testclip: ${from}-${to} s -> ${rel(out)} (${duration(out).toFixed(2)} s, scale ${scale}, quality ${q})`);
  markStep(s, 'testclip', { from, to, scale, out: rel(out) });
}
