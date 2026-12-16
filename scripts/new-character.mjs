#!/usr/bin/env node
// Add a character to a story's cast.json (version 2), validated against the rules in CHARACTERS.md.
//
//   node scripts/new-character.mjs <story> <id> [--kind wojak|npc] [--role host|lead|support|extra] [--name "text"]
//        [--costume captain | --costume-base owner --costume-set hat=bowler,topColor=#3a2e28]
//        [--historical napoleon | --hair combed --beard goatee --mustache walrus --hat bicorn --outfit military_coat --glasses round --scar cheek --medals a,b]
//        [--height 1.8] [--face smirk] [--arms hips] [--seed 7] [--force] [--dry]
//   node scripts/new-character.mjs <story> --group passengers --count 6 [--costumes gentleman,clerk,lady] [--seed 4]    (a crowd of NPC extras)
//   node scripts/new-character.mjs --list                  (every costume / historical preset / face / arms preset the catalog knows)
//   node scripts/new-character.mjs <story> --check         (validate story/<story>/cast.json and print the warnings)
//   node scripts/new-character.mjs <story> --upgrade       (rewrite a version 1 cast.json as version 2; the old file is kept as cast.v1.json)
//
// Defaults: the first character of a story is White Wojak, the host (kind wojak, role host); every later one is a Gray NPC. --historical implies kind npc.
// A real person is ALWAYS a Gray NPC with --historical (a preset id, or slots); Wojak is the time traveller and is only ever dressed in a --costume.
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs, P, die } from './pipeline/lib/common.mjs';
import { validateCast, castWarnings, isLegacy, loadCatalog } from './pipeline/lib/cast.mjs';

const { pos, opt } = parseArgs(process.argv.slice(2));
const cat = loadCatalog();
if (opt.help || (!pos.length && !opt.list)) {
  console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').split('\n').slice(1, 17).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
  process.exit(opt.help ? 0 : 2);
}
if (opt.list) {
  console.log('kinds:   ' + Object.entries(cat.kinds).map(([k, v]) => `${k} (${v})`).join('\n         '));
  console.log('\ncostumes:\n' + Object.entries(cat.costumes).map(([k, v]) => `  ${k.padEnd(16)} ${v}`).join('\n'));
  console.log('\nhistorical presets: ' + cat.historical_presets.join(' '));
  for (const [k, v] of Object.entries(cat.historical_slots)) console.log(`  slot ${k.padEnd(9)} ${v}`);
  console.log('\nfaces (wojak): ' + cat.faces.join(' ') + '\nfaces (npc):   ' + cat.faces_npc.join(' ') + '\narms: ' + cat.arms.join(' '));
  process.exit(0);
}
const story = pos[0];
const dir = P('story', story);
const file = path.join(dir, 'cast.json');
if (!fs.existsSync(dir)) die(`no story/${story} (create it first: node scripts/new-story.mjs ${story} ...)`);
const read = () => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { version: 2, characters: [] });

if (opt.check) {
  const c = read();
  const e = validateCast(c);
  for (const w of castWarnings(c)) console.log('  WARN', w);
  if (e.length) die(`story/${story}/cast.json:\n  - ${e.join('\n  - ')}`);
  console.log(`story/${story}/cast.json OK (${c.characters.length} characters${c.groups ? ', groups: ' + Object.keys(c.groups).join(', ') : ''})`);
  process.exit(0);
}

let cast = read();
if (opt.upgrade) {
  if (!isLegacy(cast)) die('cast.json is already version 2');
  fs.copyFileSync(file, path.join(dir, 'cast.v1.json'));
  // fabio/lookout -> wojak (first is the host), crew/boss -> npc, the old outfit becomes the costume of the same name when the catalog has it
  const map = { fabio: 'captain', lookout: 'sailor', crew: 'stoker', boss: 'owner' };
  cast = {
    version: 2,
    note: 'upgraded from version 1 (old file: cast.v1.json). Check the costume ids.',
    characters: cast.characters.map((x, i) => {
      const kind = i === 0 || x.outfit === 'lookout' || x.outfit === 'fabio' ? 'wojak' : 'npc';
      const o = { id: x.id, name: x.name ?? x.id, kind, role: i === 0 ? 'host' : x.role === 'hero' ? 'lead' : (x.role ?? 'support'), height: x.height ?? 1.8, costume: x.costume ?? map[x.outfit] ?? 'passenger_suit' };
      return o;
    }),
  };
  const e = validateCast(cast);
  if (e.length) die('upgrade produced an invalid cast:\n  - ' + e.join('\n  - '));
  if (!opt.dry) fs.writeFileSync(file, JSON.stringify(cast, null, 2) + '\n');
  console.log(`story/${story}/cast.json upgraded (${cast.characters.length} characters); old file kept as cast.v1.json. Check the costume ids.`);
  process.exit(0);
}
if (isLegacy(cast)) die(`story/${story}/cast.json is version 1 (Stumble outfits). Run: node scripts/new-character.mjs ${story} --upgrade`);
cast.version = 2;

if (opt.group) {
  const count = Number(opt.count ?? 6);
  cast.groups = { ...(cast.groups ?? {}), [opt.group]: { kind: 'npc', count, ...(opt.costumes ? { costumes: String(opt.costumes).split(',') } : {}), ...(opt.seed ? { seed: Number(opt.seed) } : {}) } };
} else {
  const id = pos[1];
  if (!id) die('say the character id: node scripts/new-character.mjs <story> <id> --kind wojak|npc ...');
  if (cast.characters.some((x) => x.id === id) && !opt.force) die(`"${id}" is already in cast.json (--force replaces it)`);
  const haveWojak = cast.characters.some((x) => x.kind === 'wojak');
  const historical = opt.historical || ['hair', 'beard', 'mustache', 'hat', 'outfit', 'glasses', 'scar', 'medals'].some((k) => opt[k]);
  const kind = opt.kind ?? (historical ? 'npc' : haveWojak ? 'npc' : 'wojak');
  const ch = { id, name: opt.name ?? id, kind };
  ch.role = opt.role ?? (kind === 'wojak' && !cast.characters.some((x) => x.role === 'host') ? 'host' : kind === 'npc' && !historical ? 'extra' : 'support');
  ch.height = Number(opt.height ?? 1.8);
  if (opt['costume-base']) {
    const set = {};
    for (const kv of String(opt['costume-set'] ?? '').split(',').filter(Boolean)) { const [k, ...v] = kv.split('='); set[k] = v.join('='); }
    ch.costume = { base: opt['costume-base'], ...set };
  } else if (opt.costume && opt.costume !== true) ch.costume = opt.costume;
  if (historical) {
    const h = {};
    if (opt.historical && opt.historical !== true) h.preset = opt.historical;
    for (const k of ['who', 'hair', 'beard', 'mustache', 'hat', 'outfit', 'glasses', 'scar']) if (opt[k] && opt[k] !== true) h[k] = opt[k];
    if (opt.medals) h.medals = String(opt.medals).split(',');
    ch.historical = h;
  }
  if (opt.face) ch.face = opt.face;
  if (opt.arms) ch.arms = opt.arms;
  if (opt.seed) ch.seed = Number(opt.seed);
  cast.characters = cast.characters.filter((x) => x.id !== id).concat(ch);
}
const e = validateCast(cast);
if (e.length) die('not added:\n  - ' + e.join('\n  - '));
for (const w of castWarnings(cast)) console.log('  WARN', w);
if (opt.dry) console.log(JSON.stringify(cast, null, 2));
else {
  fs.writeFileSync(file, JSON.stringify(cast, null, 2) + '\n');
  console.log(`story/${story}/cast.json: ${opt.group ? `group "${opt.group}" x${cast.groups[opt.group].count} (ids ${opt.group}1..${opt.group}${cast.groups[opt.group].count})` : `added "${pos[1]}"`}. Use it in beats.md:  cast=${opt.group ? opt.group + '1' : pos[1]}`);
}
