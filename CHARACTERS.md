# Characters: White Wojak and Gray NPC

Two characters, both drawn from the client's turnaround sheets (traced vectors, `src/engine/char/*`, element library in `public/char/`).

| | White Wojak | Gray NPC |
|---|---|---|
| `kind` | `"wojak"` | `"npc"` |
| who | the **host**: the time-traveller who goes to the event. Always. | **every real historical figure**, plus every extra and crowd member |
| skin | white `#fbf8f2` (fixed) | grey `~#8c8c8c` (fixed) |
| dressed by | a `costume` (captain, sailor, stoker ...) | a `costume` and/or `historical` layers (hair, beard, moustache, hat, outfit, glasses, scar, medals) |
| expressions | the sheet's five (smirk, angry, shock, worried, sad) + composed ones | the sheet's three (angry, shock, smirk) + composed ones |

## The rules (the validator enforces the first five)

1. **The host is White Wojak, always.** `role: "host"` requires `kind: "wojak"`; every story needs at least one Wojak; one host per story. Other Wojaks (a second time traveller, "Lookout Wojak") are `role: "lead"` or `"support"`.
2. **White Wojak is never historical.** No `historical` block on a Wojak, and a Wojak costume has no hair / beard / moustache keys. A Wojak in a captain's uniform is still the time-traveller *doing* the job; the real Captain Smith, if he appears, is a Gray NPC with `historical` layers.
3. **A real person is a Gray NPC with `historical`** (a preset id, or slots, or a preset plus overrides). Looks alone must say who it is: build the era from beard / hat / outfit, not from a name tag.
4. **Skin is fixed by kind.** A costume may not set `skin`.
5. **Extras are NPCs** (`role: "extra"`). For a crowd use `groups` (see below) instead of hand-writing 20 entries.
6. Ids are letters / digits / `_` and start with a letter; they are what `beats.md` uses (`cast=cap,nap`).
7. The art is the client's sheet linework only. Do not add freehand shapes: new parts are traced/composed in the same thin black line (see "How to add").

## cast.json (version 2)

`story/<id>/cast.json`, schema in `template/characters/cast.schema.json` + `character.schema.json`, example `story/titanic/cast.json`.

```jsonc
{
  "version": 2,
  "characters": [
    { "id": "cap", "name": "Captain Wojak", "kind": "wojak", "role": "host", "height": 1.8,
      "costume": "captain", "face": "worried", "arms": "hips" },
    { "id": "nap", "name": "Napoleon", "kind": "npc", "role": "support",
      "historical": { "preset": "napoleon" } },
    { "id": "admiral", "kind": "npc",
      "costume": { "base": "officer", "topColor": "#1a2250" },
      "historical": { "hat": "bicorn", "beard": "mutton_chops", "medals": ["star"], "colors": { "hat": "#15192e" } } }
  ],
  "groups": { "crowd": { "kind": "npc", "count": 8, "costumes": ["gentleman", "clerk", "lady"], "seed": 11 } }   // -> extras crowd1..crowd8
}
```

| key | meaning |
|---|---|
| `id` | the beats.md id |
| `name` | free text for humans |
| `kind` | `wojak` or `npc` (required) |
| `role` | `host` (Wojak only, one) / `lead` / `support` / `extra`. Default: first Wojak = host, later Wojak = support, NPC = extra (support if `historical`) |
| `height` | metres feet to crown, default 1.8 |
| `costume` | omitted = bare (grey shorts, the sheet's turnaround). A catalog id (`"captain"`), or `{ "base": "owner", ...overrides }` (colours, hat, ...), or a complete inline garment JSON |
| `historical` | NPC only. `preset` (id of `public/char/layers/historical.json`) and/or slots `hair beard mustache hat outfit glasses scar medals`, `colors` (slot -> `#rrggbb`), `who` (real name, for humans). Slots given next to a preset override that preset's slot |
| `face`, `arms` | resting expression / arm preset (default `neutral`, `down`); acting clips override them per moment |
| `seed` | idle / crowd variation (default: hash of the id) |
| `groups.<g>` | `count` (1..40) NPC extras `<g>1..<g>N`, cycling `costumes`, seeded heights |

Known ids (costumes, historical presets, faces, arm presets) live in ONE file: `template/characters/catalog.json`. The validator only warns about an id that is not listed there (so a new asset works before it is catalogued), `node scripts/new-character.mjs --list` prints it. When the costume / npc agents add data, add the ids to that file.

Version 1 files (`{ "outfit": "fabio|lookout|crew|boss" }`, the Stumble cast) still load and render with the old rig, with a deprecation warning. Migrating: `node scripts/new-character.mjs <story> --upgrade` (keeps `cast.v1.json`).

## Make a character (scaffold)

```bash
node scripts/new-character.mjs --list                                    # what the catalog knows
node scripts/new-character.mjs titanic cap --costume captain --face worried          # first one = White Wojak, host
node scripts/new-character.mjs titanic nap --historical napoleon --name Napoleon     # --historical => Gray NPC
node scripts/new-character.mjs titanic admiral --hat bicorn --beard mutton_chops --medals star,ribbon --costume-base officer --costume-set topColor=#1a2250
node scripts/new-character.mjs titanic --group crowd --count 8 --costumes gentleman,clerk,lady
node scripts/new-character.mjs titanic --check                           # validate (rules above) + warnings
```
It refuses anything the rules forbid (e.g. `--kind wojak --beard full`) and prints the line to use in `beats.md`.

## How cast.json reaches the screen

```
story/<id>/cast.json --loadStory--> validateCast / castWarnings / normalizeCast   (scripts/pipeline/lib/cast.mjs)
   --film step--> src/films/<film>/story.resolved.json  "cast": [ { id, kind, role, height, costume, historical, face, arms, seed } ... ]
   --StoryFilm (template/runtime/story_film.ts)-->  per member:  spec = wojakSpec({ ...SPECS[costume.base], ...overrides }, kind);  spec.cast = member
                                                    new StumbleActor(spec, height, { res, drawer: drawWojak })
   --every frame--> acting.ts returns a StumblePose (face names, arms presets, handL/handR, talk, turn/look/tilt, walk ...)
                    drawWojak(ctx, spec, pose)  [src/engine/char/pose_adapter.ts, same function names as the old wojakdraw.ts]
                        kind wojak -> traced White Wojak elements (heads.ts, body.ts) + costume layers (costume.ts)
                        kind npc   -> traced Gray NPC elements + costume layers + spec.cast.historical layers (npc.ts, public/char/layers/)
```
* `normalizeCast` fills `role / height / face / arms / seed` and expands `groups`, so everything downstream sees plain entries.
* The pose_adapter reads `spec.cast` (the whole entry) for `historical`, `face`, `arms`, `seed`. Face names used by `acting.ts` / `chars.ts` clips map to the rig's expressions inside the adapter (not in the story).
* `hat` / `hatMain`... keys in a costume override use the same names as `StumbleSpec` today; the costume agent's JSON garments (`costume.ts`) are the long-term form, and `costume: {base, ...}` passes the overrides on unchanged.
* This round's status: `template/runtime/story_film.ts` builds Wojak/NPC actors through the existing `wojakSpec` / `drawWojak` names; when the traced rig lands behind those names nothing here changes. `historical` layers are carried in `spec.cast` but only drawn once `npc.ts` is merged.

## How to add ...

**a costume (a job / uniform).** A garment is data (JSON, `costume.ts`): layers fitted to the traced body (jacket, trousers, shoes, hat, collar/tie, stripes, buttons), clipped to the body outline, hat on the head-top anchor, sleeves following the arm rig. Add `public/char/costumes/<id>.json` (copy the nearest costume and edit colours / pieces), list it in `template/characters/catalog.json` `costumes`, then `"costume": "<id>"`. A one-off colour variant needs no file: `"costume": { "base": "owner", "hat": "bowler", "topColor": "#3a2e28" }`. Wojak costumes carry no hair / beard layers; NPC facial hair goes in `historical`, not the costume.

**a historical figure.** Add an entry to `public/char/layers/historical.json` (npc.ts): `{ "id": "lincoln", "hair": "...", "beard": "chin_curtain", "hat": "tophat", "outfit": "frock_coat", ... }` built only from existing layer ids (or new layer SVG paths in the same thin style), list the id in `catalog.json` `historical_presets`, then in cast.json `"historical": { "preset": "lincoln" }`. Test it as a silhouette first: with the name hidden, would a viewer guess the era? A figure needing three overrides in every story belongs in `historical.json`.

**an expression.** Wojak: smirk angry shock worried sad (traced from the sheet) + composed neutral, talk shapes, laugh, cry, wink, closed, cold, deadpan, smug, terror, disgust, relieved. NPC: angry shock smirk + composed ones with the "L" nose and dot eyes. New ones are element JSONs under `public/char/exprs/` composed from traced parts (mouth patches, brows, eyes) in the same line, never freehand. List the name in `catalog.json` `faces`; use it as `face` in cast.json or from an acting clip.

**an extra / a crowd.** One NPC with a `costume` (and `seed` to vary idle motion), or `groups` for N. Same face and body, different costume and height: variety comes from garments and `historical` layers, not new drawings.

**a prop / emote mark.** `hands.ts` / `marks.ts` (hand poses, held props, sweat drops, anger veins ...); referenced from acting clips, not from cast.json.

## Titanic example

`story/titanic/cast.json` (v2): `fabio` = Captain Wojak (host, `captain`), `lookout` = Lookout Wojak (`sailor`), `crew` = Stoker NPC (`stoker`), `boss` = Owner NPC (`owner`), plus six extras (`pax_gentleman`, `pax_clerk`, `pax_lady`, `steward`, `officer`, `pax_tycoon` = the owner suit recoloured with a bowler and a walrus moustache). The four old ids are kept so `beats.md` and the hand-made film keep working; the costume ids are the ones `src/films/titanic2/costumes.ts` already defines. `cast.v1.json` is the old Stumble cast.

## Checklist before a story

- [ ] one Wojak host, every historical person is an NPC with `historical`
- [ ] `node scripts/new-character.mjs <id> --check` prints OK and no WARN you do not understand
- [ ] each beat's `cast=` ids exist (`run.mjs beats` warns otherwise)
- [ ] test render of the cast on one still (`run.mjs stills <id>`): faces readable at wide shot size, hats on heads, no beard on Wojak
