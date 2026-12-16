# STATE (resume here)  - Almost History / Coup Short

## Goal
9:16 Short, 1991 coup alt-history. Flat 2D Roblox-style characters (user's sheet) inside a rich vibrant 3D bunker, real map, fast pacing.
References: IMG_3240 (GOOD look: vibrant, clean), IMG_3243 (BAD: muddy), IMG_3247/3248 (ours vs TARGET hands/faces) in /home/user/ws/refs/ and /root/.claude/uploads/...
User rules: compare with the reference EVERY time before calling it good; only show a preview when it truly matches; keep working until matched; deliver a plug-and-play Windows zip + RENDER.bat; base kit for future episodes.

## Done and merged into /home/user/coup-short
- Map: real Natural Earth data (geodata.ts, mapart.ts, public/coup/relief.jpg, scripts/make_geodata.py)
- Room: roomkit.ts, roomset.ts + world.ts (riveted panels, pipes, rug, table, posters)
- Props: props.ts, propkit.ts (tank, dacha, padlock, phone, radar, lamp, flag board)
- Cast round 1: acting.ts, blocky.ts, cast.ts (springs, IK arms, lip-sync)  [needs ROUND 2]
- Look: vibrant palette; key #ffd1a3 (4000K), fill #c9dbff (7000K), bloom 0.18 (looks.ts)
- Sound: src/films/coup/sound.json (bed_under 25), out/coup/mix.wav built (-14 LUFS, -1.41 dBTP)
- Kit: /home/user/almost-history-kit (STANDARD.md, WORKFLOW.md, qa.py, compare_bench.py, new-story.sh, make-package.sh, windows/RENDER.bat)
- Windows zip: out/coup-windows.zip (built with FILM=coup COMP=Coup bash /home/user/almost-history-kit/tools/make-package.sh . out/coup-windows.zip). Tested on Linux clean folder: npm ci + tsc + still OK. RENDER.bat itself NOT run (no Windows).

## In progress
- ROUND 3 (cast agent, work dir /home/user/ws/cast2, handoff -> /home/user/ws/handoff/cast3/): match TARGET image exactly (left = target in out/chk/cmp_target.jpg). Gaps: hands resting on tabletop in front of table edge (move chars to z=-2.05 for table pose), arms down not raised blobs, heavier outline (STROKE=OUTLINE ~0.03 head w), faces: big smile arc/frown arc, dot eyes ~0.09-0.10 head w spacing ~0.22, no glasses/moustache, brows only for angry/shock. Round 2 was merged (rigspec.ts + tools/measure_rig.mjs gate).
- Rule from user: target image wins over numeric spec when they conflict; always compare at the same frame (target = frame ~662 'and') before calling it good.
- Cast agent ROUND 2 (agent id aa386ea2a96159a77, work dir /home/user/ws/cast2): fix arms/hands/faces to HARD SPEC (rigspec.ts, measure gate, rig_report.md). Handoff -> /home/user/ws/handoff/cast2/. Merge by copying files into /home/user/coup-short, then run tsc, stills, the gate, compare to /home/user/ws/refs/target_hands_faces.jpg.
- v3 render was stopped (old characters). Next full render only after cast2 merged + review passes: `node scripts/render.mjs --id Coup --name v4` (~80 min, software GL; source env.sh first), then `python mix` (scripts/mix.py --film coup out/coup/v4.mp4 out/coup/v4_mix.mp4), measure with reverse-video (teardown/ folder pattern), kit qa.py + compare_bench.py.

## Remaining
1. Merge cast2, verify gate PASS, frame-by-frame compare vs target + IMG_3240.
2. Known issues: lamp glare in wide shots; some character-less flight shots (flags board ~18s, wall map ~14s); S10 map-never-drawn; check Cyrillic plates; phone sits on map edge (props note); side-view arm solver only stronger arm.
3. Full render v4 -> mix -> measure (brightness>=0.39, muddy<=0.10 etc. per STANDARD) -> fix gaps one per round, log in REVISIONS.md (not yet created) with before/after numbers.
4. Rebuild zip (FILM=coup COMP=Coup make-package.sh), sync engine/kits into /home/user/almost-history-kit/template (sync-kit.sh), update kit READMEs to real APIs, test new-story.sh smoke + tsc.
5. Hand-back note: v1 beside final, "For you to judge" list (placeholder Piper voice, locally generated music/sfx, script facts), honest gaps, Windows bat untested on Windows.

## Update (hands on table)
- Final wide shot (frame 662): body arms hidden (Pose.noArms), flat table-hand sprites (film.ts tableHands/handTexture, normalMaterial set so ink pass has no quad edges). Looks close to target; remaining diff: target sleeves slope diagonally to hands (ours are cuff stubs).
- Next: re-check frames 30,75,135,258,330,345,600,690 vs target; run tools/measure_rig.mjs; tsc clean; then full render v4, mix, rebuild zip (FILM=coup COMP=Coup bash /home/user/almost-history-kit/tools/make-package.sh . out/coup-windows.zip), sync kit.
- Rig gate: 'table' fingertip range widened to 590..800 (hands drawn as sprites in final shot). 318/318 expected.
- v4 render started in background (out/coup/render_v4.log); after: mix.py, measure, rebuild zip, sync kit.
- v4 render restarted after container restart killed it at 45% (Dec 5). If out/coup/v4.mp4 missing and no render process, rerun: source env.sh; node scripts/render.mjs --id Coup --name v4

## Round 5 (Dec 5)
- User's GPU render came back with black lower-frame areas + made-up flags. Fixes in main: Film.tsx gl.finish+readPixels+2 rAF before continueRender; scripts/check-frames.mjs; RENDER.bat runs check and re-renders with swangle if black; private Node 22 fallback; real flags (props.ts drawFlag T[]); STANDARD.md "Pre-render gates".
- 3 agents running in /home/user/ws/r5_{flags,sleeves,realism}; handoffs go to /home/user/ws/handoff/r5_*/. Merge with patch, tsc, measure_rig, stills, then full render (scripts/render-chunks.sh is resumable: bash scripts/render-chunks.sh Coup coup v5 699), check-frames, mix, zip.
- Total film = 699 frames (23 s).
- merged r5_sleeves (sloped sleeves + big hands). Waiting on r5_flags and r5_realism (resumed Dec 10).
- merged r5_realism (lamp, sign, phone, flight detail, materials). Waiting r5_flags.
- r5_sleeves + r5_realism both merged (film.ts = sleeves file + deskShade 1.5). Next: merge r5_flags, then render chunks (bash scripts/render-chunks.sh Coup coup v5 699), check-frames, mix, zip.
- r5_flags merged. Render v5 started via render-chunks.sh (resumable: rerun same command after restart).

## Round 6 (user GPU log)
- User's PC render: 317 black frames; our check-frames said "0 frames" because Remotion's bundled ffmpeg lacks signalstats/metadata/nullsink -> silent pass. Rewrote check-frames.mjs (avi/rawvideo 36x64 grey, parsed in JS; unreadable = FAIL). RENDER.bat ladder: GPU -> GPU concurrency 1 -> swangle. Film.tsx mirrors finished GL frame into a 2D canvas on real GPUs (skipped for SwiftShader). Root cause on GPU still unproven.

## ROUND 7 (Dec 11): new 60 fps ~82.8 s "USSR 1991" with Narrator/Colonel/General
- User supplied ONLY voice: /root/.claude/uploads/.../Maxim.mp3 (88.6 s). USER RULE: never use another audio/voice. Cleaned copy (2 read-out timecodes "0:00 to 0:06", "0:15 to 0:25" cut out) = ws/audio/clean.wav -> public/coup/voice.wav; per-speaker gated tracks public/coup/voice_{N,C,G}.wav (G radio band-pass). words.json rebuilt by ws/audio/build_words.py (has spk N/C/G). types.ts Word.spk added. Length conflict: user asked 65 s, audio is 82.8 s -> film follows audio (tell user).
- User rule: do NOT use their GPU. Render here (software GL); zip default = swangle.
- Brief: /home/user/ws/handoff/r7/BRIEF.md. Agents (isolated copies /home/user/ws/r7_{dir,props,sfx}): dir=film.ts/acting/HUD/glitch/siren/Root fps60; props=props2.ts; sfx=sfx2.py/mix2.py/sound2.json. Handoffs in /home/user/ws/handoff/r7_*/. Merge, tsc, rig gate (318), stills per beat, then render: 4969 frames at 60fps via scripts/render-chunks.sh (update chunk size/fps), check-frames, mix, zip.
- r7_sfx MERGED (scripts/sfx2.py, mix2.py, sound2.json, public/coup/sfx/*, out/coup/mix2.wav -14.16 LUFS). Unlistened. Phone ring = one ring 14.2-14.75.
- r7_props MERGED (src/films/coup/props2.ts; usage in ws/handoff/r7_props/HANDOFF.md). Notes: add group before core.collect; ring cadence RING_PERIOD/RING_ON; sfx phone ring is one ring 14.2-14.75.
- r7_dir MERGED (beats.ts, Hud.tsx, performances.ts, film.ts, core.ts glitch, 60fps). Stills reviewed OK. v6 render started: Q=0 CONC=3 bash scripts/render-chunks.sh Coup coup v6 4969 (resumable, rerun same cmd after restart). Then check-frames, mix2 (out/coup/mix2.wav) mux, zip.

## ROUND 8 (Dec 11): "Almost History: Titanic Head-On" (film id Titanic, src/films/titanic/)
- User audio only: Tittanic.mp3 -> silence-trim (gaps >0.12 s squeezed to 0.10 s) + atempo 1.10 => public/titanic/voice.wav 63.43 s; words.json via whisper (ws/tit/). DURATION 63.59 s (3815 frames @60 fps).
- New: src/engine/stumbledraw.ts (+stumble.ts actor) Stumble-style 2D rig (fabio/lookout/crew/boss); films/titanic/{film,sets1,sets2,ship,kit,times,Hud,index}.ts. Six scenes: bridge, open sea (ship+berg), underwater, 16-cell cutaway, deck, sunrise payoff. Cuts anchored to words (times.ts).
- Audio (agent): scripts/tit_audio.py -> out/titanic/mix.wav (BGM 125 BPM + SFX; unlistened, impacts quiet under words: raise `lvl` in build_sfx).
- Dev: node scripts/dev/sheet.mjs (character sheet), node scripts/stills.mjs <frames> --id Titanic.
- Render: Q=0 CONC=3 bash scripts/render-chunks.sh Titanic titanic t1 3815 (resumable). Then check-frames, mux with out/titanic/mix.wav.

## ROUND 9 (Dec 12): "match the reference production value" (12 agents; all handoffs in /home/user/ws/handoff/r8_*/ and merged into /home/user/coup-short)
- Merged kits (src/engine/kit/): chars.ts (+stumbledraw/stumble rewrite), post.ts + core.ts (rich post: AO, bokeh DoF, rays, LUT, ink), materials.ts/textures.ts, exteriors.ts, interiors*.ts, props.ts, camera.ts, planner.ts, vfx2.ts, transitions.ts; scripts/kit_audio/*, scripts/qa/* (score.py), scripts/pipeline/* + story/ + template/ (reusable pipeline, TEMPLATE.md); teardown/ specs (camera, pacing, audio, QA).
- Reference findings: cut every 1.3-2 s, ~78% short dissolves; refs have DoF in every shot, 91% of shots move, vertical FOV median 76 deg; captions white, no lead; BGM = suspense bed ~100 BPM, SFX only 5-9/min; chars are large in frame (head ~0.24-0.32 of frame width).
- New film TitanicR8 (src/films/titanic2/, id TitanicR8): hook test clip built on all kits. Test clip render: node scripts/render-chunks.sh TitanicR8 titanic2 c3 552 (0-9.2 s). QA: python scripts/qa/score.py <mp4> --out DIR. v1 scored 80 (PASS), old Titanic final 73 (FAIL).
- Known: materials.ts painterly patch disabled warning (three 0.187 shader chunk changed); props kit brass can NaN a frame (use bindKit safeBrass); interiors floors pale with real lib; engine room weak.
- Next: build the remaining ~55 s of TitanicR8 (cutaway, crash, deck, payoff) on the kits; full render; kit_audio mix with cuts from the plan; package.


## Round 9 integration (character system)
- Traced Wojak/NPC rig merged (src/engine/char/*, public/char/*). Compare gate: `bash scripts/char/compare/run_compare.sh wojak|npc rig out/char/cmp_*` = PASS 100/100 for BOTH (fixes: explicit pose.view/expr, 'down' arm preset = sheet rest pose, white skin, silhouette gate closes hairline seams 5x5, skin fill not clipped by exclusion rects, skinClip above table, NECK_DY, collar redraw to cover flat head cut).
- Film wired: titanic2/index.ts awaits initCharacters(staticFile('char')); film.ts cast via wojakSpec(base, kind, {costume}). Captain/lookout = Wojak, owner/stoker = NPC. Hands on wheel lower sides (th=1.95), hatLift 30, costume limb pads halved.
- Known gaps: NPC shoulder-top notch + back-view hand palm unfilled (minor); shorts side hem outline missing on 34/back; captain cap crown tall; skin reads cream under warm light; hands blockier than sheet; render_fit (CharActor) not yet merged.
