// Shared helpers of the story pipeline: paths, story loading + validation, step state (resume), process helpers.
// Everything here is plain Node (18-24) with no dependencies, so it runs the same on Linux and on the client's Windows PC.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { validateCast, castWarnings, normalizeCast } from './cast.mjs';

export const WIN = process.platform === 'win32';
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const P = (...a) => path.join(ROOT, ...a);

// ------------------------------------------------------------------ args
export function parseArgs(argv) {
  const pos = [];
  const opt = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const k = a.slice(2);
      const eq = k.indexOf('=');
      if (eq >= 0) opt[k.slice(0, eq)] = k.slice(eq + 1);
      else if (i + 1 < argv.length && !argv[i + 1].startsWith('--')) opt[k] = argv[++i];
      else opt[k] = true;
    } else pos.push(a);
  }
  return { pos, opt };
}

// ------------------------------------------------------------------ logging
const t0 = Date.now();
export const log = (...a) => console.log(`[${((Date.now() - t0) / 1000).toFixed(0).padStart(4)}s]`, ...a);
export const warn = (...a) => console.log('  WARN', ...a);
export function die(msg, code = 1) {
  console.error(`\nERROR: ${msg}\n`);
  process.exit(code);
}

// ------------------------------------------------------------------ json / files
export const readJson = (p, d) => {
  if (!fs.existsSync(p)) {
    if (d !== undefined) return d;
    die(`missing ${path.relative(ROOT, p)}`);
  }
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch (e) {
    die(`${path.relative(ROOT, p)} is not valid JSON: ${e.message}`);
  }
};
export const writeJson = (p, o) => {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(o, null, 2) + '\n');
};
export const mkdir = (p) => fs.mkdirSync(p, { recursive: true });
export const exists = (p) => fs.existsSync(p);
export const mtime = (p) => (fs.existsSync(p) ? fs.statSync(p).mtimeMs : 0);
export function sha(...parts) {
  const h = crypto.createHash('sha1');
  for (const p of parts) {
    if (typeof p === 'string' && fs.existsSync(p) && fs.statSync(p).isFile()) h.update(fs.readFileSync(p));
    else h.update(String(p));
  }
  return h.digest('hex').slice(0, 12);
}
/** newest mtime among files, 0 if none exist */
export const newest = (files) => Math.max(0, ...files.map(mtime));

// ------------------------------------------------------------------ story
export const STORY_DIR = (id) => P('story', id);
export function listStories() {
  const d = P('story');
  if (!fs.existsSync(d)) return [];
  return fs.readdirSync(d).filter((x) => fs.existsSync(path.join(d, x, 'story.json')));
}

const VOICE_EXT = ['wav', 'mp3', 'm4a', 'flac', 'ogg', 'aac'];

/** Load + validate story/<id>/story.json (+cast.json, beats.md) and compute every path the steps use. */
export function loadStory(id) {
  if (!id) die('say which story: node scripts/pipeline/run.mjs <step> <story id>   (stories: ' + (listStories().join(', ') || 'none yet') + ')');
  const dir = STORY_DIR(id);
  if (!exists(path.join(dir, 'story.json'))) die(`no story/${id}/story.json (stories: ${listStories().join(', ') || 'none'}; make one with: node scripts/new-story.mjs ${id} --voice file.mp3)`);
  const raw = readJson(path.join(dir, 'story.json'));
  const errs = validateStory(raw, id);
  if (errs.length) die(`story/${id}/story.json:\n  - ${errs.join('\n  - ')}`);
  const film = raw.film ?? id.toLowerCase().replace(/[^a-z0-9]/g, '');
  const voiceFile = raw.voice?.file ?? VOICE_EXT.map((e) => `voice.${e}`).find((f) => exists(path.join(dir, f)));
  const s = {
    ...raw,
    id,
    film,
    comp: raw.comp ?? film.charAt(0).toUpperCase() + film.slice(1),
    mode: raw.mode ?? 'template',
    fps: raw.fps ?? 60,
    dir,
    voiceSrc: voiceFile ? path.join(dir, voiceFile) : null,
    build: path.join(dir, 'build'),
    srcDir: P('src', 'films', film),
    pubDir: P('public', film),
    outDir: P('out', film),
    paths: {},
  };
  s.paths = {
    voiceBuild: path.join(s.build, 'voice.wav'),
    voicePublic: path.join(s.pubDir, 'voice.wav'),
    words: path.join(s.srcDir, 'words.json'),
    beats: path.join(s.build, 'beats.json'),
    plan: path.join(s.build, 'plan.json'),
    planFilm: path.join(s.srcDir, 'plan.json'),
    resolved: path.join(s.srcDir, 'story.resolved.json'),
    mix: path.join(s.build, 'mix.wav'),
    mixOut: path.join(s.outDir, 'mix.wav'),
    stills: path.join(s.build, 'stills'),
    test: path.join(s.build, 'test'),
    qa: path.join(s.build, 'qa'),
    state: path.join(s.build, 'state.json'),
    picture: path.join(s.outDir, 'picture.mp4'),
    final: path.join(s.outDir, `${id}_final.mp4`),
    parts: path.join(s.outDir, 'picture_parts'),
    package: path.join(s.outDir, 'package'),
  };
  s.cast = exists(path.join(dir, 'cast.json')) ? readJson(path.join(dir, 'cast.json')) : { characters: [] };
  const ce = validateCast(s.cast);
  for (const w of castWarnings(s.cast)) warn(`story/${id}/cast.json: ${w}`);
  if (ce.length) die(`story/${id}/cast.json:\n  - ${ce.join('\n  - ')}`);
  s.cast = { ...s.cast, characters: normalizeCast(s.cast) }; // defaults filled, groups expanded, legacy mapped
  s.beatsMd = exists(path.join(dir, 'beats.md')) ? fs.readFileSync(path.join(dir, 'beats.md'), 'utf8') : '';
  return s;
}

export function validateStory(s, id) {
  const e = [];
  const isStr = (v) => typeof v === 'string' && v.length > 0;
  if (!isStr(s.title)) e.push('"title" (string) is required');
  if (s.mode && !['template', 'hand'].includes(s.mode)) e.push('"mode" must be "template" (film generated from the plan) or "hand" (an existing hand-made film folder)');
  if (s.fps !== undefined && ![30, 60].includes(s.fps)) e.push('"fps" must be 30 or 60 (the engine renders at 60)');
  if (s.film !== undefined && !/^[a-z0-9]+$/.test(s.film)) e.push('"film" must be lower-case letters/digits (it is the folder under src/films/)');
  if (s.comp !== undefined && !/^[A-Za-z][A-Za-z0-9-]*$/.test(s.comp)) e.push('"comp" must be a Remotion composition id (letters, digits, "-")');
  if (s.look !== undefined && !isStr(s.look)) e.push('"look" must be a look preset name (template/looks/presets.json) or an object');
  if (s.sets !== undefined && !Array.isArray(s.sets)) e.push('"sets" must be an array of { id, kit }');
  for (const [i, x] of (s.sets ?? []).entries()) if (!isStr(x.id) || !isStr(x.kit)) e.push(`sets[${i}] needs "id" and "kit"`);
  if (s.music !== undefined && typeof s.music !== 'object') e.push('"music" must be an object { style, bpm, key }');
  if (s.voice?.ingest?.tempo !== undefined && !(s.voice.ingest.tempo >= 0.8 && s.voice.ingest.tempo <= 1.5)) e.push('voice.ingest.tempo must be 0.8..1.5');
  void id;
  return e;
}

export { validateCast, castWarnings, normalizeCast } from './cast.mjs';

// ------------------------------------------------------------------ step state (resume)
export function loadState(s) {
  return readJson(s.paths.state, { steps: {} });
}
export function saveState(s, st) {
  writeJson(s.paths.state, st);
}
export function markStep(s, name, info) {
  const st = loadState(s);
  st.steps[name] = { ...info, at: new Date().toISOString() };
  saveState(s, st);
}

// ------------------------------------------------------------------ processes
let _py;
export function python() {
  if (_py) return _py;
  const cands = [process.env.PY, path.join(process.env.HOME || '', '.claude/skills/reverse-video/.venv/bin/python'), WIN ? 'python' : 'python3', 'python'].filter(Boolean);
  for (const c of cands) {
    const r = spawnSync(c, ['-c', 'import numpy'], { encoding: 'utf8' });
    if (r.status === 0) return (_py = c);
  }
  die('no Python with numpy found (set PY=/path/to/python; the reverse-video venv has everything)');
}
export function pyHas(mod) {
  return spawnSync(python(), ['-c', `import ${mod}`], { encoding: 'utf8' }).status === 0;
}

let _ff;
/** ffmpeg: the system one, else Remotion's bundled one (`npx remotion ffmpeg`) */
export function ffmpegCmd() {
  if (_ff) return _ff;
  if (process.env.FFMPEG) return (_ff = [process.env.FFMPEG]);
  const r = spawnSync('ffmpeg', ['-version'], { encoding: 'utf8', shell: WIN });
  if (r.status === 0) return (_ff = ['ffmpeg']);
  return (_ff = [WIN ? 'npx.cmd' : 'npx', 'remotion', 'ffmpeg']);
}
export function ffmpeg(args, o = {}) {
  const [c, ...pre] = ffmpegCmd();
  const r = spawnSync(c, [...pre, '-hide_banner', '-y', ...args], { encoding: 'utf8', cwd: ROOT, shell: WIN, maxBuffer: 1 << 28 });
  if (r.status !== 0 && !o.soft) die(`ffmpeg failed: ${args.join(' ')}\n${(r.stderr || '').slice(-1500)}`);
  return r;
}
/** duration (s) of a media file using ffprobe, else ffmpeg's banner */
export function duration(file) {
  const p = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], { encoding: 'utf8', shell: WIN });
  if (p.status === 0 && p.stdout.trim()) return parseFloat(p.stdout.trim());
  const r = ffmpeg(['-i', file], { soft: true });
  const m = /Duration: (\d+):(\d+):([\d.]+)/.exec(r.stderr || '');
  return m ? +m[1] * 3600 + +m[2] * 60 + parseFloat(m[3]) : NaN;
}

/** run a command, streaming its output to our console (and optionally a log file); resolves with the exit code */
export function run(cmd, args, o = {}) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd: o.cwd ?? ROOT, env: { ...process.env, ...(o.env ?? {}) }, shell: WIN, stdio: ['ignore', 'pipe', 'pipe'] });
    const out = o.log ? fs.createWriteStream(o.log, { flags: 'a' }) : null;
    const pipe = (d) => {
      if (!o.quiet) process.stdout.write(d);
      out?.write(d);
    };
    child.stdout.on('data', pipe);
    child.stderr.on('data', pipe);
    child.on('close', (code) => {
      out?.end();
      resolve(code ?? 1);
    });
  });
}
export function runSync(cmd, args, o = {}) {
  return spawnSync(cmd, args, { cwd: o.cwd ?? ROOT, env: { ...process.env, ...(o.env ?? {}) }, encoding: 'utf8', shell: WIN, maxBuffer: 1 << 28 });
}

/** env for Remotion renders: software GL only (no GPU), browser from REMOTION_BROWSER if set */
export function renderEnv() {
  return { REMOTION_GL: process.env.REMOTION_GL || 'swangle' };
}

export const kitHas = (rel) => exists(P(rel));

/** which of the other agents' modules are present in this tree */
export function detectKit() {
  const k = {
    planner: kitHas('src/engine/kit/planner.ts'),
    camera: kitHas('src/engine/kit/camera.ts'),
    post: kitHas('src/engine/kit/post.ts'),
    materials: kitHas('src/engine/kit/materials.ts'),
    chars: kitHas('src/engine/kit/chars.ts'),
    interiors: kitHas('src/engine/kit/interiors.ts'),
    exteriors: kitHas('src/engine/kit/exteriors.ts'),
    props: kitHas('src/engine/kit/props.ts'),
    vfx2: kitHas('src/engine/kit/vfx2.ts'),
    transitions: kitHas('src/engine/kit/transitions.ts'),
    kitAudio: kitHas('scripts/kit_audio/mix.py'),
    qa: kitHas('scripts/qa/score.py'),
    pacingSpec: kitHas('teardown/pacing_spec.json'),
    referenceSpec: kitHas('teardown/reference_spec.json'),
  };
  return k;
}

export const fmtT = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, '0')}`;
export const rel = (p) => path.relative(ROOT, p).split(path.sep).join('/');
