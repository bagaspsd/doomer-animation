# Almost History story template

One package per story, one command per step, same quality every time. Everything renders with software GL (no GPU is ever used).

```
story/<id>/story.json   title, film folder, composition, voice ingest, look, sets, music, captions, plan seed
story/<id>/cast.json    the characters: White Wojak (the host, always) + Gray NPCs (every historical figure, extras, crowds); version 2, see CHARACTERS.md
story/<id>/voice.mp3    the CLIENT'S recording (wav/mp3/m4a). The only voice that is ever used.
story/<id>/beats.md     optional: labelled beats anchored to words (hook / setup / escalation / gag / payoff ...)
story/<id>/script.txt   optional: the exact narration text, so captions keep your spelling
story/<id>/build/       everything the pipeline writes (voice.wav, beats.json, plan.json, mix.wav, stills/, test/, qa/, state.json)
```

## Quick start (new story in ~10 minutes of work + render time)

```bash
source env.sh                                             # software GL, python venv, browser
node scripts/new-story.mjs coup2 --voice ~/rec/coup2.mp3 --title "Almost History: ..." \
     --cast host=wojak:captain,pal=wojak:sailor,boss=npc:owner --sets stage.room,stage.sea --look office-day
node scripts/new-character.mjs coup2 nap --historical napoleon   # more characters any time (CHARACTERS.md); --check validates
node scripts/pipeline/run.mjs make-all coup2 --until testclip   # ingest, words, beats, plan, film, audio, stills, 8 s test clip
#   look at story/coup2/build/stills_sheet.jpg and story/coup2/build/test/test.mp4, edit beats.md / story.json, then:
node scripts/pipeline/run.mjs make-all coup2 --from beats --until qa
node scripts/pipeline/run.mjs make-all coup2 --from render      # full chunked render -> check -> mux -> package  (resumable)
node scripts/pipeline/run.mjs winpack coup2                     # the CPU-only Windows kit: out/coup2/coup2-windows.zip
```

## The steps (`node scripts/pipeline/run.mjs <step> <id>`)

| step | does | writes | notes |
|---|---|---|---|
| `ingest` | trims silences > 0.12 s to 0.10 s, optional tempo (atempo), peak-normalises the client's recording | `build/voice.wav`, `public/<film>/voice.wav` | recipe from the Titanic voice; reproduces it byte for byte |
| `words` | faster-whisper word times (`--script` matching if `script.txt`) | `src/films/<film>/words.json` | `words.mode: "keep"` never overwrites a curated file |
| `beats` | parses `beats.md` against the words | `build/beats.json` | anchors: seconds, `"word"`, `"word"#2`, `i:120` |
| `plan` | runs `src/engine/kit/planner.ts` (stub until it exists), checks cut statistics against the references | `build/plan.json` | prints cuts/min, median, % of cuts on a word vs targets |
| `film` | generates `src/films/<film>/` from `template/film/*.tmpl`, registers it, runs `tsc` | index/looks/adapters/story.resolved (regenerated); film/sets/acting (yours) | `hand` stories only get their registration checked |
| `audio` | `scripts/kit_audio/mix.py` (stub until it exists): bed + SFX on every cut/beat, ducking, -14 LUFS | `build/mix.wav`, `out/<film>/mix.wav` | prints LUFS and true peak |
| `stills` | one frame in the middle of each shot, contact sheet | `build/stills/`, `build/stills_sheet.jpg` | `--scale 0.5 --max 24` |
| `testclip` | renders 5-10 s (`--from/--to`, default `qa.testClip`) at full quality and muxes the mix | `build/test/test.mp4` | the unit the director reviews |
| `qa` | `scripts/qa/score.py` (stub until it exists) on the test clip | `build/qa/` | `render` refuses to start on FAIL (`--ignore-qa`) |
| `render` | full picture, 240-frame chunks, bundle once, retry twice, resumable | `out/<film>/picture_parts/`, `picture.mp4` | parts are dropped automatically when code or data changed |
| `check` | black/blank frame scan (`scripts/check-frames.mjs`) | | exit 1 lists the seconds |
| `mux` | picture + mix -> final (re-encodes only if `deliver.fps` differs) | `out/<film>/<id>_final.mp4` | |
| `package` | upload folder: mp4, thumbnail, SRT, description, QA report, contact sheet, manifest | `out/<film>/package/<id>/` | |
| `winpack` | Windows render kit | `out/<film>/<id>-windows.zip` | needs `audio` and `plan` done |
| `make-all` | all of the above in order; `--from X --until Y --skip a,b --force` | | `status <id>` shows what is done, `doctor` shows which kit modules exist |

Steps skip themselves when their outputs are newer than their inputs; `--force` redoes one.

## story.json (all keys)

```jsonc
{
  "title": "Almost History: ...", "film": "folderUnderSrcFilms", "comp": "RemotionCompositionId",
  "mode": "template",            // "hand" = an existing hand-made film folder (titanic): the pipeline never touches its code
  "fps": 60, "deliver": { "fps": 30 },     // engine renders at 60; set deliver.fps to re-encode for upload
  "voice": { "file": "voice.mp3", "install": "always|if-missing|never",
             "ingest": { "trimSilenceOver": 0.12, "keepGap": 0.10, "thresholdDb": -44, "tempo": 1.0, "peak": 0.9 } },
  "words": { "mode": "auto|keep", "model": "small.en", "lang": "en" },
  "look": "dusk-sea",            // preset of template/looks/presets.json, or a name from "looks"
  "looks": { "my-look": { "base": "dusk-sea", "fogD": 0.01, "keyColor": "#ffd0a0" } },
  "sets": [ { "id": "bridge", "kit": "stage.room", "look": "bridge-gold", "density": 0.8, "seed": 3 } ],
  "music": { "style": "quirky", "bpm": 125, "key": "A minor" },  "audio": { "lufs": -14, "truePeak": -1.5 },
  "captions": { "words": 1, "y": 0.79, "size": 96, "stroke": 22 },   // FilmDef.captions (src/Captions.tsx)
  "plan": { "seed": 8, "targetShotLen": [1.3, 2.0] },
  "qa": { "testClip": { "from": 6, "to": 14 } }
}
```

## How to add ...

**a character.** `node scripts/new-character.mjs <id> <char> --costume captain` (first character = White Wojak, the host) or `--historical napoleon` (a real person = Gray NPC with modular layers),
`--group crowd --count 8` for extras; or edit `cast.json` by hand: `{ "id": "cook", "kind": "npc", "costume": { "base": "stoker", "hat": "beanie" } }`.
Rules (the pipeline validates them): the host is always White Wojak; Wojak is never historical; every real person is a Gray NPC with `historical` layers. Costumes, historical presets, expressions: `CHARACTERS.md`.
Use the id in `beats.md` (`cast=host,cook`). Characters' acting: `src/films/<film>/acting.ts` (override per character/mood) or the chars kit clips. Old version 1 casts (`outfit: fabio|lookout|crew|boss`) still render, with a deprecation warning (`new-character.mjs <id> --upgrade`).

**a set.** Write a builder `(o) => ({ group, bounds, slots:{a,b,c,d}, focus, update?, look? })` (see `template/sets/builtin.ts`), register it in `src/films/<film>/sets.ts`
under a name (`'mystory.lighthouse'`), and add `{ "id": "lighthouse", "kit": "mystory.lighthouse" }` to story.json `sets`. Kit modules need no code:
every `buildX()` exported by `src/engine/kit/interiors.ts` / `exteriors.ts` shows up as `interiors.x` / `exteriors.x` after the `film` step.

**a look.** Add `"looks": { "storm": { "base": "overcast-day", "fogD": 0.012, "key": 1.0 } }` and use `"look": "storm"` (story or per set). Fields: `LookSpec` in `template/runtime/types.ts`;
unknown fields (the post kit's vignette/grain/LUT) go straight to Core. Or add a preset to `template/looks/presets.json` for every story.

**a beat.** One line in `beats.md`: `- gag @ "tray" set=cut mood=funny size=close cast=hero text="ICE TRAY"`. The planner starts a new shot at the beat, uses its set/size/cast/mood,
the HUD shows `text` for 1.8 s, the mixer puts a stinger/impact/riser on it. Re-run `--from beats`.

**a camera move.** Name it in the beat (`recipe=low-hero`) or let the planner choose; recipes live in the camera kit.

## Windows (client PC, CPU only)

`winpack` builds `<id>-windows.zip`: project + this story's plan/words/mix + `RENDER.bat`. The client double-clicks it: it installs a private Node if needed, `npm ci`,
renders with `REMOTION_GL=swangle` (never the GPU) in resumable chunks, scans for black frames, muxes `mix.wav` and writes `out\FINAL.mp4`. RENDER.bat has NOT been run on Windows
(there is no Windows here); its steps are the same Node commands that were run on Linux. See `template/windows/README_WINDOWS.txt`.

## Rules baked in

* only the client's voice (`voice.*`); the mixer's SFX/music are synthesised locally
* every time in a film is a pure function of t, anchored to words (beats.md anchors, planner cuts) so a re-take moves the film, not the other way round
* nothing in `story/<id>/build` is hand-edited; delete it to start clean
* the host is White Wojak and nobody historical is Wojak (CHARACTERS.md); the cast is validated at every step that loads the story
* the old films (coup, titanic, mill, starter) are untouched and still compile
