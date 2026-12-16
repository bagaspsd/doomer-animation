// Step: audio. words + cuts (from the plan) + events (beats) + the client's voice -> build/mix.wav (and out/<film>/mix.wav).
// Uses scripts/kit_audio/mix.py (agent "audio") when present, else scripts/pipeline/audio_stub.py. Contract: template/INTERFACES.md.
import fs from 'node:fs';
import path from 'node:path';
import { P, readJson, writeJson, exists, mkdir, log, warn, die, detectKit, python, run, markStep, duration, mtime, rel, ffmpeg } from './lib/common.mjs';

export async function audioStep(s, o = {}) {
  const kit = detectKit();
  if (s.audio?.script) return customAudio(s, o);
  const voice = exists(s.paths.voicePublic) ? s.paths.voicePublic : s.paths.voiceBuild;
  if (!exists(voice)) die('no voice: run ingest first');
  const plan = readJson(s.paths.plan, null);
  const beats = readJson(s.paths.beats, []);
  const words = readJson(s.paths.words);
  const dur = +(words[words.length - 1].e + 0.45).toFixed(3);
  const ins = [voice, s.paths.words, s.paths.plan, s.paths.beats, s.dir + '/story.json'];
  const engine = kit.kitAudio ? 'kit_audio' : 'stub';
  if (!o.force && exists(s.paths.mix) && mtime(s.paths.mix) > Math.max(...ins.map(mtime)) && readJson(path.join(s.build, 'audio.json'), {}).engine === engine) {
    log(`audio: up to date (${rel(s.paths.mix)})`);
    return;
  }
  if (!plan) die('no plan: run plan first (the mix needs the cut list)');
  const cuts = plan.shots.slice(1).map((x) => +x.a.toFixed(3));
  const events = [];
  for (const b of beats) {
    if (b.text) events.push({ t: b.t0, kind: 'pop', gain_db: -8, text: b.text });
    if (['gag', 'payoff', 'button'].includes(b.label)) events.push({ t: b.t0, kind: b.label === 'gag' ? 'stinger' : 'impact', gain_db: b.label === 'gag' ? -6 : -8, beat: b.id });
    if (b.label === 'escalation') events.push({ t: Math.max(0, b.t0 - 0.9), kind: 'riser', gain_db: -12, beat: b.id });
  }
  mkdir(s.build);
  const cutsF = path.join(s.build, 'cuts.json');
  const evF = path.join(s.build, 'events.json');
  writeJson(cutsF, cuts);
  writeJson(evF, events);
  const m = s.music ?? {};
  const common = ['--voice', voice, '--words', s.paths.words, '--cuts', cutsF, '--events', evF, '--duration', String(dur), '--style', m.style ?? 'quirky', '--bpm', String(m.bpm ?? 120), '--lufs', String(s.audio?.lufs ?? -14), '--tp', String(s.audio?.truePeak ?? -1.5), '--out', s.paths.mix];
  const script = kit.kitAudio ? P('scripts/kit_audio/mix.py') : P('scripts/pipeline/audio_stub.py');
  if (!kit.kitAudio) warn('scripts/kit_audio/mix.py is not in the tree: using the STUB mixer (voice + plucked bed + whooshes). Re-run `audio --force` after the merge.');
  const code = await run(python(), [script, ...common], { env: { PYTHONPATH: P('scripts') } });
  if (code !== 0) die('the audio mix failed');
  mkdir(s.outDir);
  fs.copyFileSync(s.paths.mix, s.paths.mixOut);
  // verify what we promise: loudness and true peak
  const r = ffmpeg(['-i', s.paths.mix, '-af', 'loudnorm=I=-14:TP=-1.5:print_format=json', '-f', 'null', '-'], { soft: true });
  const j = /\{[^{}]*"input_i"[^{}]*\}/.exec(r.stderr || '');
  let meas = {};
  if (j) meas = JSON.parse(j[0]);
  const info = { engine, cuts: cuts.length, events: events.length, seconds: +duration(s.paths.mix).toFixed(2), lufs: +meas.input_i, truePeak: +meas.input_tp };
  writeJson(path.join(s.build, 'audio.json'), info);
  log(`audio: ${engine} mix ${info.seconds}s, ${info.lufs} LUFS, true peak ${info.truePeak} dB, ${cuts.length} cut cues, ${events.length} event cues`);
  markStep(s, 'audio', info);
}

/** story.json audio.script: a hand-made mixer of the film (titanic: scripts/tit_audio.py) that writes out/<film>/mix.wav */
async function customAudio(s, o) {
  const script = P(s.audio.script);
  if (!exists(script)) die(`audio.script ${s.audio.script} does not exist`);
  const ins = [script, s.paths.words, s.paths.voicePublic];
  if (!o.force && exists(s.paths.mix) && mtime(s.paths.mix) > Math.max(...ins.map(mtime))) {
    log(`audio: up to date (hand-made mixer ${s.audio.script})`);
    return;
  }
  const code = await run(python(), [script, ...(s.audio.args ?? [])]);
  if (code !== 0) die(`${s.audio.script} failed`);
  const made = s.paths.mixOut;
  if (!exists(made)) die(`${s.audio.script} did not write ${rel(made)}`);
  mkdir(s.build);
  fs.copyFileSync(made, s.paths.mix);
  const r = ffmpeg(['-i', s.paths.mix, '-af', 'loudnorm=I=-14:TP=-1.5:print_format=json', '-f', 'null', '-'], { soft: true });
  const j = /\{[^{}]*"input_i"[^{}]*\}/.exec(r.stderr || '');
  const meas = j ? JSON.parse(j[0]) : {};
  const info = { engine: s.audio.script, seconds: +duration(s.paths.mix).toFixed(2), lufs: +meas.input_i, truePeak: +meas.input_tp };
  writeJson(path.join(s.build, 'audio.json'), info);
  log(`audio: ${s.audio.script} -> ${info.seconds}s, ${info.lufs} LUFS, true peak ${info.truePeak} dB`);
  markStep(s, 'audio', info);
}
