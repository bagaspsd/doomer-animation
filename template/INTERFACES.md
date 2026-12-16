# Interfaces the story template codes against

The template (`scripts/pipeline/*`, `template/runtime/*`) talks to modules written by other agents in this sprint. Where a module is
not in the tree yet, the template uses a stub with the SAME contract (listed below) and `run.mjs doctor` shows which is which.
When a real module arrives: re-run `film` (regenerates `src/films/<film>/adapters.ts`), `plan --force`, `audio --force`, `qa`.

`node scripts/pipeline/run.mjs doctor` prints present/MISSING for every module below.

| Module (owner) | File | Stub used while missing |
|---|---|---|
| planner (pacing) | `src/engine/kit/planner.ts` | `template/stubs/planner.stub.ts` |
| camera rigs (camera) | `src/engine/kit/camera.ts` | `template/stubs/camera.stub.ts` |
| acting clips (chars) | `src/engine/kit/chars.ts` | `template/runtime/acting.ts` defaultActing |
| interior / exterior sets | `src/engine/kit/interiors.ts`, `exteriors.ts` | `template/sets/builtin.ts` (stage.*) |
| mixer (audio) | `scripts/kit_audio/mix.py` | `scripts/pipeline/audio_stub.py` |
| judge (qa) | `scripts/qa/score.py` | `scripts/pipeline/qa_stub.py` |
| post / materials / vfx (post, materials, vfx) | `core.ts`, `kit/post.ts`, `kit/materials.ts`, `kit/vfx2.ts` | none needed: Core's API is unchanged; extra look fields pass through |

## 1. Planner: `src/engine/kit/planner.ts`

```ts
planShots(words: {w:string; s:number; e:number; p?:string}[], opts: {
  duration: number;            // last word end + 0.45
  seed: number;                // determinism
  words, beats,                // also passed inside opts
  beats: Beat[];               // from beats.md (template/runtime/types.ts: id,label,t0,t1,set,mood,size,cast,recipe,text,hold)
  sets: string[];              // set ids of story.json
  cast: string[];              // character ids of cast.json
  targetShotLen?: [number, number];
}): ShotPlan[]                 // or { shots: ShotPlan[] }
```
Accepted export names (first found wins): `planShots planStory planFilm makePlan buildPlan plan default`.
`ShotPlan` fields (aliases accepted, see `template/runtime/plan_normalize.ts`): `id`, `a`/`start`/`t0` (s), `b`/`end`/`t1`, `size`
(`establishing|wide|medium|close|extreme-close|insert`), `recipe` (camera recipe name), `beat`, `set`, `cast[]`, `mood`, `hold`, `gag`, `text`, `seed`.
The normaliser makes the shots contiguous (first starts at 0, each ends where the next starts, last ends at the duration), maps unknown
sets to the beat's set, drops unknown characters and records which word each cut lands on. Any extra fields are kept and passed to the film.
Pure function of its inputs: the pipeline runs it in plain Node (esbuild bundle), so it must not touch `document`/WebGL.

## 2. Camera: `src/engine/kit/camera.ts`

```ts
planShotCamera(kind: string,                 // the plan's `recipe`, e.g. 'push-in-medium', 'low-hero', 'orbit-slow'
               subject: { center: Vector3; height: number; radius: number; facing: Vector3; bounds: Box3 (also min,max);
                          size: string; groundY: number; aspect: number; seed: number },
               duration: number)
  -> (t: number) => State   |   { at(t) | sample(t) | eval(t) | cam(t) }       // t = seconds since the cut, 0..duration
State = { pos, tgt, fov, roll, focus, aperture }     // Vector3 | [x,y,z]; fov vertical degrees; roll radians
```
`template/runtime/camera_api.ts` `adaptKitCamera()` wraps it; a throw or a missing function falls back to the stub rigs. Stub recipe names
(the planner stub emits these; the real planner emits camera.ts's own): `static-hold push-in-wide push-in-medium push-in-close dolly-side
orbit-slow crane-down low-hero top-down macro-push rack-focus handheld-close`.

## 3. Chars: `src/engine/kit/chars.ts` + the traced rig (`src/engine/char/*`)

`perform(who: string, clip: string, t0: number, t: number): StumblePose` (clips used by the template: `idle talk panic shrug cheer angry relieved`).
The cast comes from `cast.json` version 2 (see `CHARACTERS.md`): each member `{ id, kind: 'wojak'|'npc', role, height, costume, historical?, face, arms, seed }`.
`StoryFilm` makes `spec = wojakSpec({ ...SPECS[costume base], ...overrides }, kind)`, attaches the member as `spec.cast`, and a `StumbleActor(spec, height, { drawer: drawWojak })`.
Contract with `src/engine/char/pose_adapter.ts`: it keeps exporting `drawWojak(ctx, spec, pose)` and `wojakSpec(base, kind)` (same names as the old `wojakdraw.ts`), reads `spec.kind`
and `spec.cast.{historical,face,arms,seed}`, and draws the traced elements (kind wojak = white, npc = grey) with the costume and historical layers on top.
Version 1 entries (`outfit: fabio|lookout|crew|boss`) keep going through `StumbleActor(outfit)` + `registerOutfit`.

## 4. Sets (interiors / exteriors / own)

A set is `(o: {id, seed, density}) => { group, bounds, slots:{a,b,c,d}, focus, update?(t,{camPos}), look?, groundY? }` (`runtime/types.ts` SetBuilder).
Any exported `buildX / makeX / createX` of `interiors.ts` / `exteriors.ts` is auto-registered as `interiors.x` / `exteriors.x` by
`runtime/kit_sets.ts` (returns Object3D or `{group, ...}`; slots/bounds are derived from the geometry when absent). Use that name as `"kit"` in story.json.

## 5. Audio: `scripts/kit_audio/mix.py` (CLI)

```
python scripts/kit_audio/mix.py --voice voice.wav --words words.json --cuts cuts.json --events events.json
       --style quirky --bpm 120 --duration 63.6 --lufs -14 --tp -1.5 --out mix.wav
```
`cuts.json` = `[seconds, ...]` (every shot boundary), `events.json` = `[{t, kind: 'pop'|'impact'|'stinger'|'riser', gain_db, beat?, text?}]` (from beats.md labels:
text -> pop, gag -> stinger, payoff/button -> impact, escalation -> riser 0.9 s early). Output: stereo wav of exactly `--duration`, -14 LUFS, true peak <= -1.5 dB.
Run with `PYTHONPATH=scripts`. The ONLY voice in the mix is `--voice` (the client's recording).

## 6. QA: `scripts/qa/score.py` (CLI)

`score.py clip.mp4 --audio mix.wav --words words.json --out DIR --test-clip` -> writes `score.json report.md sheet.png`; exit code 0 PASS / 1 WARN / 2 FAIL.
The `qa` step stores the verdict; `render` refuses to start on FAIL (`--ignore-qa` to override).

## 7. Core / post look fields

`Core.view(scene, 1, opts)` receives every look field that is not one of the template's own (`top hor bot sun* fog* hemi* key* shadow ink bloom bloomThr tint grade`)
as extra view options. When the post agent adds `vignette`, `grain`, `dof`, `lut`, ... put them in a look preset (`template/looks/presets.json`) or in
story.json `looks.<name>` and they reach Core unchanged. Grade fields go in `look.grade`.
