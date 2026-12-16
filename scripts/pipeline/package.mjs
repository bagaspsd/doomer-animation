// Steps package (the upload folder) and winpack (the software-GL render kit for the client's Windows PC).
import fs from 'node:fs';
import path from 'node:path';
import { P, readJson, exists, mkdir, log, warn, die, python, run, markStep, ffmpeg, rel, duration, fmtT, runSync } from './lib/common.mjs';

const srtTime = (t) => {
  const ms = Math.round(t * 1000);
  const p = (n, w = 2) => String(n).padStart(w, '0');
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`;
};

export async function packageStep(s, o = {}) {
  if (!exists(s.paths.final)) die('no final video yet: run mux first');
  const d = path.join(s.paths.package, s.id);
  fs.rmSync(d, { recursive: true, force: true });
  mkdir(d);
  fs.copyFileSync(s.paths.final, path.join(d, `${s.id}.mp4`));
  const dur = duration(s.paths.final);
  const th = Math.min(dur * 0.08, 3);
  ffmpeg(['-ss', String(th), '-i', s.paths.final, '-frames:v', '1', '-q:v', '2', path.join(d, 'thumbnail.jpg')]);
  const words = readJson(s.paths.words);
  // captions as SRT, 3 words a line, broken at punctuation
  const lines = [];
  let cur = [];
  for (const w of words) {
    cur.push(w);
    if (cur.length >= 3 || /[.!?,;:]/.test(w.p ?? '')) {
      lines.push(cur);
      cur = [];
    }
  }
  if (cur.length) lines.push(cur);
  fs.writeFileSync(path.join(d, `${s.id}.srt`), lines.map((l, i) => `${i + 1}\n${srtTime(l[0].s)} --> ${srtTime(l.at(-1).e)}\n${l.map((w) => w.w + (w.p ?? '')).join(' ')}\n`).join('\n'));
  const beats = readJson(s.paths.beats, []);
  const chapters = beats.filter((b) => ['hook', 'setup', 'payoff'].includes(b.label)).map((b) => `${fmtT(b.t0).replace(/^0:/, '0:')} ${b.note ?? b.label}`);
  fs.writeFileSync(path.join(d, 'description.txt'), `${s.title}\n\n${words.map((w) => w.w + (w.p ?? '')).join(' ')}\n\n${chapters.join('\n')}\n`);
  for (const [src, name] of [[path.join(s.build, 'stills_sheet.jpg'), 'contact_sheet.jpg'], [path.join(s.paths.qa, 'report.md'), 'qa_report.md'], [path.join(s.paths.qa, 'sheet.png'), 'qa_sheet.png'], [path.join(s.paths.qa, 'score.json'), 'qa_score.json'], [s.paths.plan, 'plan.json']]) if (exists(src)) fs.copyFileSync(src, path.join(d, name));
  const manifest = { id: s.id, title: s.title, seconds: +dur.toFixed(2), files: fs.readdirSync(d), builtAt: new Date().toISOString(), steps: readJson(s.paths.state, {}).steps };
  fs.writeFileSync(path.join(d, 'manifest.json'), JSON.stringify(manifest, null, 2));
  log(`package: ${rel(d)} (${manifest.files.join(', ')})`);
  markStep(s, 'package', { dir: rel(d) });
  void o;
}

export async function winpackStep(s, o = {}) {
  if (!exists(s.paths.mix)) die('no mix.wav: run the audio step first (the Windows package ships the finished mix)');
  if (!exists(s.paths.plan)) die('no plan: run the plan step first');
  const out = o.out ? path.resolve(o.out) : path.join(s.outDir, `${s.id}-windows.zip`);
  const code = await run(python(), [P('scripts/pipeline/make_winpack.py'), '--root', P('.'), '--id', s.id, '--film', s.film, '--comp', s.comp, '--mix', s.paths.mix, '--out', out]);
  if (code !== 0) die('could not build the Windows package');
  markStep(s, 'winpack', { zip: rel(out) });
  void runSync; void warn;
}
