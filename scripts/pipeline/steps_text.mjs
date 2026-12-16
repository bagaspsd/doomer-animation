// Steps ingest, words, beats: from the client's recording to word times and labelled beats.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { mkdir, readJson, writeJson, exists, mtime, log, warn, die, markStep, duration, rel } from './lib/common.mjs';
import { runPy } from './lib/pyrun.mjs';
import { parseBeats } from './lib/beats.mjs';

const fileHash = (p) => crypto.createHash('sha1').update(fs.readFileSync(p)).digest('hex').slice(0, 12);


export async function ingestStep(s, o = {}) {
  if (!s.voiceSrc || !exists(s.voiceSrc)) die(`story/${s.id}/ has no voice file (voice.wav|mp3|m4a): drop the client's recording there. No other voice is ever used.`);
  const ing = { trimSilenceOver: 0.12, keepGap: 0.1, thresholdDb: -44, tempo: 1.0, peak: 0.9, trim: true, ...(s.voice?.ingest ?? {}) };
  const sig = JSON.stringify([ing, fileHash(s.voiceSrc)]);
  const stamp = path.join(s.build, 'ingest.sig');
  mkdir(s.build);
  if (!o.force && exists(s.paths.voiceBuild) && exists(stamp) && fs.readFileSync(stamp, 'utf8') === sig) {
    log(`ingest: up to date (${rel(s.paths.voiceBuild)})`);
  } else {
    const args = [s.voiceSrc, s.paths.voiceBuild, '--trim-over', ing.trimSilenceOver, '--keep-gap', ing.keepGap, '--threshold-db', ing.thresholdDb, '--tempo', ing.tempo, '--peak', ing.peak, '--report', path.join(s.build, 'ingest_report.json')];
    if (ing.trim === false) args.push('--no-trim');
    const code = await runPy('ingest_voice.py', args);
    if (code !== 0) die('voice ingest failed');
    fs.writeFileSync(stamp, sig);
  }
  const rep = readJson(path.join(s.build, 'ingest_report.json'), {});
  // install into the engine's public folder (where the film and the mixer read it)
  const policy = s.voice?.install ?? (s.mode === 'hand' ? 'if-missing' : 'always');
  mkdir(s.pubDir);
  let installed = 'kept the existing file';
  if (policy === 'always' || (policy === 'if-missing' && !exists(s.paths.voicePublic))) {
    fs.copyFileSync(s.paths.voiceBuild, s.paths.voicePublic);
    installed = `installed -> ${rel(s.paths.voicePublic)}`;
  }
  let same = null;
  if (exists(s.paths.voicePublic)) {
    const a = fs.readFileSync(s.paths.voiceBuild);
    const b = fs.readFileSync(s.paths.voicePublic);
    same = a.length === b.length && a.equals(b);
  }
  const d = duration(s.paths.voicePublic);
  log(`ingest: ${rep.input_s}s -> ${rep.output_s}s (${rep.silences_squeezed} silences squeezed, tempo x${rep.tempo}); ${installed}; build copy ${same === null ? '' : same ? 'is byte-identical to the installed voice' : 'DIFFERS from the installed voice (the installed one is used)'}; voice length ${d.toFixed(2)}s`);
  markStep(s, 'ingest', { ...rep, installed, identicalToInstalled: same });
}

export async function wordsStep(s, o = {}) {
  const mode = s.words?.mode ?? (s.mode === 'hand' ? 'keep' : 'auto');
  mkdir(s.srcDir);
  const have = exists(s.paths.words);
  const voice = exists(s.paths.voicePublic) ? s.paths.voicePublic : s.paths.voiceBuild;
  if (!exists(voice)) die('no ingested voice yet: run the ingest step first');
  const stale = have && mtime(voice) > mtime(s.paths.words) + 1000 && mode !== 'keep';
  if (have && !o.force && !stale) {
    log(`words: ${mode === 'keep' ? 'kept (curated words.json, mode "keep")' : 'up to date'} (${rel(s.paths.words)})`);
  } else {
    if (have && mode === 'keep' && o.force) warn('mode "keep": --force rewrites a curated words.json');
    const args = [voice, s.paths.words, '--model', s.words?.model ?? 'small.en', '--lang', s.words?.lang ?? 'en'];
    const script = path.join(s.dir, 'script.txt');
    if (exists(script)) args.push('--script', script);
    const code = await runPy('make_words.py', args);
    if (code !== 0) die('word timing failed (faster-whisper needed: the reverse-video venv has it)');
  }
  const words = readJson(s.paths.words);
  const vd = duration(voice);
  const last = words[words.length - 1];
  if (!words.length) die('words.json is empty');
  if (last.e > vd + 0.15) warn(`the last word ends at ${last.e}s but the voice is ${vd.toFixed(2)}s long: words.json belongs to another take`);
  if (last.e < vd - 3) warn(`words.json stops ${(vd - last.e).toFixed(1)}s before the voice ends: whisper lost the tail?`);
  const talk = words.reduce((a, w) => a + (w.e - w.s), 0) / vd;
  log(`words: ${words.length} words, ${(words.length / vd * 60).toFixed(0)} wpm, voice ${(talk * 100).toFixed(0)}% talking, ends ${last.e}s`);
  markStep(s, 'words', { words: words.length, wpm: +(words.length / vd * 60).toFixed(1), voiceSeconds: +vd.toFixed(2) });
}

export async function beatsStep(s) {
  const words = readJson(s.paths.words);
  const dur = +(words[words.length - 1].e + 0.45).toFixed(3);
  const beats = s.beatsMd ? parseBeats(s.beatsMd, words, dur) : [];
  for (const b of beats) {
    if (b.set && s.sets && !s.sets.some((x) => x.id === b.set)) warn(`beat ${b.id}: set "${b.set}" is not in story.json sets (${s.sets.map((x) => x.id).join(', ')})`);
    for (const c of b.cast ?? []) if (!s.cast.characters.some((x) => x.id === c)) warn(`beat ${b.id}: character "${c}" is not in cast.json`);
  }
  writeJson(s.paths.beats, beats);
  log(`beats: ${beats.length} beats${beats.length ? ' (' + beats.map((b) => `${b.label}@${b.t0}`).join(', ') + ')' : ' (no beats.md: the planner works from the words alone)'}`);
  markStep(s, 'beats', { beats: beats.length });
}
