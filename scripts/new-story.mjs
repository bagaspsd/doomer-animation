#!/usr/bin/env node
// Start a new story: scaffolds story/<id>/ (story.json, cast.json, beats.md, voice.*) ready for the pipeline.
//
//   node scripts/new-story.mjs <id> --voice path/to/recording.mp3 [--title "Almost History: ..."] [--film folder]
//        [--cast host=wojak:captain,boss=npc:owner] [--sets stage.room,stage.sea] [--look dusk-sea] [--bpm 120] [--music quirky]
//
// <id>: letters/digits/-/_ (the folder name under story/). --film: the folder under src/films/ and public/ (default: id, lower case, letters+digits).
// --cast: id=kind:costume (kind wojak = the host, npc = everybody else; costumes: see node scripts/new-character.mjs --list). Without --voice an empty package is made and the pipeline tells you what is missing.
// Next: node scripts/pipeline/run.mjs make-all <id> --until testclip     (see TEMPLATE.md)
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs, P, die, readJson } from './pipeline/lib/common.mjs';

const { pos, opt } = parseArgs(process.argv.slice(2));
const id = pos[0];
if (!id || opt.help) {
  console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').split('\n').slice(1, 9).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
  process.exit(id ? 0 : 2);
}
if (!/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(id)) die('id may contain letters, digits, - and _ only');
const dir = P('story', id);
if (fs.existsSync(dir) && !opt.force) die(`story/${id} already exists (use --force to overwrite its story.json/cast.json/beats.md)`);
fs.mkdirSync(dir, { recursive: true });

const film = (opt.film ?? id).toLowerCase().replace(/[^a-z0-9]/g, '');
if (!film) die('--film must contain letters or digits');
const comp = opt.comp ?? film.charAt(0).toUpperCase() + film.slice(1);
if (fs.existsSync(P('src/films', film)) && !opt.force) die(`src/films/${film} already exists: pick another --film (or use --force if it is this story's own generated film)`);

let voiceFile;
if (opt.voice && opt.voice !== true) {
  if (!fs.existsSync(opt.voice)) die(`voice file not found: ${opt.voice}`);
  const ext = path.extname(opt.voice).toLowerCase().slice(1) || 'wav';
  voiceFile = `voice.${ext}`;
  fs.copyFileSync(opt.voice, path.join(dir, voiceFile));
}

const presets = readJson(P('template/looks/presets.json'));
const look = opt.look ?? 'office-day';
if (!presets[look]) die(`unknown look "${look}" (${Object.keys(presets).join(', ')})`);

// --cast id=kind:costume,...   kind wojak|npc (the first wojak is the host); default "host=wojak:captain,boss=npc:owner".
// The old Stumble form (fabio,boss,crew=lookout) still works and writes a version 1 cast.json (deprecated, see CHARACTERS.md).
const castSpec = String(opt.cast ?? 'host=wojak:captain,boss=npc:owner').split(',').map((x) => x.trim()).filter(Boolean);
const heights = { fabio: 2.0, lookout: 1.8, crew: 1.8, boss: 2.0 };
const legacyCast = castSpec.every((c) => !c.includes(':') && heights[c.includes('=') ? c.split('=')[1] : c]);
const characters = castSpec.map((c, i) => {
  const [cid, rest] = c.includes('=') ? c.split('=') : [c, c];
  if (legacyCast) {
    if (!heights[rest]) die(`cast "${c}": outfit must be one of ${Object.keys(heights).join(', ')}`);
    return { id: cid, name: cid, outfit: rest, height: heights[rest], role: i === 0 ? 'hero' : 'support' };
  }
  const [kind, costume] = rest.includes(':') ? rest.split(':') : [rest, undefined];
  if (kind !== 'wojak' && kind !== 'npc') die(`cast "${c}": kind must be wojak or npc (id=kind:costume)`);
  const host = kind === 'wojak' && !castSpec.slice(0, i).some((y) => /=wojak\b/.test(y));
  return { id: cid, name: cid, kind, role: host ? 'host' : kind === 'npc' ? 'extra' : 'support', height: 1.8, ...(costume ? { costume } : {}) };
});
const kits = String(opt.sets ?? 'stage.room,stage.sea').split(',').map((x) => x.trim()).filter(Boolean);
const story = {
  title: opt.title ?? id,
  film,
  comp,
  mode: 'template',
  fps: 60,
  voice: { file: voiceFile, ingest: { trimSilenceOver: 0.12, keepGap: 0.1, thresholdDb: -44, tempo: 1.0, peak: 0.9 }, install: 'always' },
  words: { mode: 'auto', model: 'small.en' },
  look,
  sets: kits.map((k, i) => ({ id: k.split('.').pop() + (kits.filter((x) => x === k).length > 1 ? i : ''), kit: k })),
  music: { style: opt.music ?? 'quirky', bpm: Number(opt.bpm ?? 120), key: 'A minor' },
  audio: { lufs: -14, truePeak: -1.5, bed: 'auto' },
  captions: { words: 1, lead: 0.08, y: 0.79, size: 96, stroke: 22, strokeColor: '#0a0a0a', color: '#ffffff' },
  plan: { seed: 1 },
};
fs.writeFileSync(path.join(dir, 'story.json'), JSON.stringify(story, null, 2) + '\n');
fs.writeFileSync(path.join(dir, 'cast.json'), JSON.stringify(legacyCast ? { characters } : { version: 2, characters }, null, 2) + '\n');
fs.writeFileSync(
  path.join(dir, 'beats.md'),
  `# Beats: ${story.title}
#
# One line per beat:   - <label> @ <anchor> [key=value ...]  -- free note
# anchor: seconds (12.5) | "word" (first time it is said) | "word"#2 (third time) | i:120 (word index in words.json)
# labels: hook setup escalation reaction gag payoff button insert
# keys:   set=<set id from story.json> mood=tense|calm|panic|funny|awe  size=wide|medium|close|insert  cast=a,b  recipe=<camera recipe>  text="HUD text"
# Delete these examples and write your own; with no beats the planner works from the words alone.

- hook   @ 0.0   set=${story.sets[0].id} mood=tense size=wide   cast=${characters[0].id}  -- the first line of the story
# - setup  @ "word" set=${story.sets[story.sets.length - 1].id} mood=calm  size=medium
# - payoff @ "word" mood=awe size=wide
`
);
console.log(`created story/${id}/ (film src/films/${film}, composition ${comp})
  story.json  cast.json  beats.md  ${voiceFile ?? '(no voice yet: put the client\'s recording in story/' + id + '/voice.mp3)'}

next:
  node scripts/pipeline/run.mjs make-all ${id} --until testclip      # ingest, words, plan, film, audio, stills, test clip
  (edit story/${id}/beats.md and re-run --from beats to steer the film; see TEMPLATE.md)`);
