#!/usr/bin/env node
// The story pipeline: one command per step, and make-all.
//
//   node scripts/pipeline/run.mjs <step> <story id> [options]
//   node scripts/pipeline/run.mjs make-all <story id> [--from <step>] [--until <step>] [--skip qa,stills] [--force]
//
// steps (in order): ingest words beats plan film audio stills testclip qa render check mux package
// extra:             status  doctor  winpack  list
// Every step is resumable: it skips itself when its outputs are newer than its inputs (use --force to redo it).
// Rendering always uses software GL (REMOTION_GL=swangle): no GPU is ever touched.
import { parseArgs, loadStory, listStories, die, log, loadState, detectKit } from './lib/common.mjs';

export const STEPS = ['ingest', 'words', 'beats', 'plan', 'film', 'audio', 'stills', 'testclip', 'qa', 'render', 'check', 'mux', 'package'];

async function runStep(name, s, o) {
  log(`==== ${name} (${s.id}) ====`);
  switch (name) {
    case 'ingest': return (await import('./steps_text.mjs')).ingestStep(s, o);
    case 'words': return (await import('./steps_text.mjs')).wordsStep(s, o);
    case 'beats': return (await import('./steps_text.mjs')).beatsStep(s, o);
    case 'plan': return (await import('./plan.mjs')).planStep(s, o);
    case 'film': return (await import('./film.mjs')).filmStep(s, o);
    case 'audio': return (await import('./audio.mjs')).audioStep(s, o);
    case 'stills': return (await import('./review.mjs')).stillsStep(s, o);
    case 'testclip': return (await import('./review.mjs')).testclipStep(s, o);
    case 'qa': return (await import('./qa.mjs')).qaStep(s, o);
    case 'render': return (await import('./render.mjs')).renderStep(s, o);
    case 'check': return (await import('./render.mjs')).checkStep(s, o);
    case 'mux': return (await import('./render.mjs')).muxStep(s, o);
    case 'package': return (await import('./package.mjs')).packageStep(s, o);
    case 'winpack': return (await import('./package.mjs')).winpackStep(s, o);
    default: return die(`unknown step "${name}"`);
  }
}

function status(s) {
  const st = loadState(s);
  console.log(`story ${s.id} (${s.title}) film=${s.film} comp=${s.comp} mode=${s.mode}`);
  for (const n of STEPS) {
    const x = st.steps[n];
    console.log(`  ${n.padEnd(9)} ${x ? 'done ' + x.at : '-'}`);
  }
}

async function doctor() {
  const c0 = await import('./lib/common.mjs');
  const k = detectKit();
  console.log('kit modules in this tree (a missing one means the template falls back to its stub):');
  for (const [n, v] of Object.entries(k)) console.log(`  ${v ? 'present' : 'MISSING'}  ${n}`);
  const fsx = await import('node:fs'); const pj = (...a) => c0.P(...a);
  console.log('character rig (CHARACTERS.md):');
  for (const f of ['src/engine/char/pose_adapter.ts', 'src/engine/char/heads.ts', 'src/engine/char/body.ts', 'src/engine/char/costume.ts', 'src/engine/char/npc.ts', 'public/char/layers/historical.json']) console.log(`  ${fsx.existsSync(pj(f)) ? 'present' : 'MISSING'}  ${f}`);
  console.log('stories:', listStories().join(', ') || '(none)');
  const c = await import('./lib/common.mjs');
  console.log('python:', c.python());
  console.log('ffmpeg:', c.ffmpegCmd().join(' '));
  console.log('REMOTION_GL =', process.env.REMOTION_GL || '(unset: the pipeline sets swangle)');
  console.log('REMOTION_BROWSER =', process.env.REMOTION_BROWSER || '(unset: Remotion downloads its own)');
}

const { pos, opt } = parseArgs(process.argv.slice(2));
const [cmd, id] = pos;
if (!cmd || cmd === 'help' || opt.help) {
  console.log(`usage: node scripts/pipeline/run.mjs <${[...STEPS, 'make-all', 'status', 'doctor', 'winpack', 'list'].join('|')}> <story id> [--force] [--from step] [--until step] [--skip a,b]`);
  process.exit(cmd ? 0 : 2);
}
if (cmd === 'doctor') await doctor();
else if (cmd === 'list') console.log(listStories().join('\n'));
else {
  const s = loadStory(id);
  if (cmd === 'status') status(s);
  else if (cmd === 'make-all') {
    const from = STEPS.indexOf(opt.from ?? 'ingest');
    const until = STEPS.indexOf(opt.until ?? 'package');
    if (from < 0 || until < 0) die(`--from/--until must be one of: ${STEPS.join(' ')}`);
    const skip = new Set(String(opt.skip ?? '').split(',').filter(Boolean));
    for (const n of STEPS.slice(from, until + 1)) {
      if (skip.has(n)) {
        log(`---- ${n}: skipped by --skip`);
        continue;
      }
      await runStep(n, s, opt);
    }
    log('make-all finished');
  } else {
    if (![...STEPS, 'winpack'].includes(cmd)) die(`unknown step "${cmd}" (try: help)`);
    await runStep(cmd, s, opt);
  }
}
