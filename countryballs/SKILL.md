---
name: countryballs-beat-sync
description: Reusable 2D Countryballs animation engine synced to user-provided phonk/EDM tracks via beats.json. Supports Skit Action (Vioball Malaysia/Italy format), Remove-Color flag quiz, One More Game beat-sync, and Mirror Flag gag modes.
---
# Countryballs Beat-Sync Engine Skill

## Supported Modes
1. **skit_action (Primary, 35-42s):** Comment screenshot hook + iconic local props -> 3 historical rivals arrive -> darkening power-up transformation with traditional headgear/weapon + radial speedlines -> beat-drop fight montage snapped to `beats.json` -> bandaged rivals apologize -> funny secondary country punchline -> B&W split-screen `SUBSCRIBE | LIKE`.
2. **remove_color (Trend, 25-32s):** Top flag card + bottom ball + cursor clicking `[No] [Yes]` UI popup. Each beat strips a target color and morphs into matching countries.
3. **one_more_game (Meme Loop, 20-26s):** Split dual-color background, boss ball vs rapid-cycling challengers on every beat, 1 comedic twist mid-video, coalition rush climax, B&W `SUBSCRIBE | LIKE`.
4. **mirror_flag (No-VO Gag, 15-20s):** Smooth glide past an antique mirror reflecting each country's look-alike flag twin.

## Mandatory Build Loop
1. Run `python3 scripts/analyze_beats.py assets/audio/music.mp3 config/beats.json`.
2. Read `config/beats.json` to map:
   - `intro_window`: from `0.0s` to `drop_time - 2.0s` (hook + rivals)
   - `powerup_window`: from `drop_time - 2.0s` to `drop_time` (dramatic darkening + transformation)
   - `drop_window`: from `drop_time` onward (every clash/swap locked to `impact_peaks` / `beat_times`)
   - `outro_beat`: final strong beat -> B&W split-screen `SUBSCRIBE | LIKE`.
3. Render PNG preview keyframes at every major beat (hook, rivals, power-up, clash, aftermath, punchline, outro).
4. Visually inspect every PNG against `config/style_guide.json` and the reference videos. Loop until spotless.
5. Present PNGs for user approval BEFORE rendering MP4.


## engine2 (Phase 2/3 measured rules, supersede every number above and in engine/)
Source of truth: `docs/VIOBALL_STUDY.md` (+ `study/ART.md`, `study/MAL.md`, `study/ITA.md`). Code: `engine2/` (core, motion, fx, ui, map + mapdata2, ball + ball_flags + ball_parts, scene). Slice: `engine2/scene.js`, `scripts/stills2.mjs`, `scripts/cmp3.mjs`.
- **Canvas / framing:** 1080x1920 portrait; the 1:1 reference square lives in the middle (y 420..1500) so every comparison crop is a 1:1 square; extra map above/below. Balls are **24.3 % of the width** (d = 262 px at z = 1; 27-29 % in tight hook/clash shots, ~21-23 % in wide rival shots, 40 % on the title card).
- **Ink = 3.82 % of the ball diameter** (about 10 px at d = 262, scales with zoom, no taper, `#0A0709`), NOT 6-8 px. Hierarchy hat 0.8 / eye 0.75 / detail 0.55 / weapon 0.42 x ink. Shadow multiply rgba(15,15,30,0.33), ellipse 0.95 d x 0.185 d; cel crescent 0.08 d rgba(0,0,0,0.33); no highlights, no cheek smudges.
- **Map:** flat slate ocean `#4B597E`, flat pastel land, coast ink 2.1 px `#2F2033` and borders 2.6 px `#292D28` constant in SCREEN px, hand-wobble smoothing (Douglas-Peucker ~1 px + Catmull-Rom/Bezier, ~1 vertex per 19 px @1080), corner vignette 0.91x, era recolour only for hero + neighbours (colonial1900 recolour of modern units, see `docs/MAP_ERAS.md`), hero power-up recolour = HARD swap region by region on beats (never a glow).
- **Dark overlay:** rgba(4,8,20,0.64) over map AND balls with the 11-frame ramp `.06 .13 .23 .35 .46 .58 .69 .78 .89 .96 1`; release in 3 frames with a 1-3 frame over-bright flash; subtitles stay above the overlay.
- **Staging:** ONE coherent regional map view for the whole fight; the camera travels (hold, punch +5-14 %, whip 57-105 px/frame with horizontal motion blur, bell zoom-out 5-13 frames); characters are never teleported; the camera never rotates. Rivals enter one by one with different physics (fall from above as a blurred streak, slide in from the side, dive-bomb) and each landing = squash + dust pair. Rivals form a triangle (left/top/right) around the hero; the convergence hit is the end of the argument and starts the power-up.
- **No default hit-stop** (the references have none). Impact = 1-frame white flash on the victim + 6-11 % punch + camera punch + whip + ring + spark ticks + dust pair; knock-back squash 1.43 x 0.71 held 4 frames; thin tapered curved slash crescents (no white cones/triangles); map-plane cracks flat on the land polygon (clip to land), 1.0-1.25 d long, root 0.07 d wide.
- **Speedlines ONLY on the 1.0-1.3 s title card** (hard cut in/out, 1-frame iris disc before, 3-tone radial wedges, hero 40 % W with headgear + weapons, text). Never during the dark build or fights.
- **Eyes:** mouthless; neutral / dome / angry slit (inner end down, spacing 0.46-0.48 d, 0.0 to +0.1 d below the centre) / bored / lens / halflid / vscar / closed / squint; they swap in ONE frame. Power-up order: vscar while lying -> lens (opening) -> halflid -> sharp angry slits with 2 brow ticks -> snap upright.
- **Event times** sit on the 30 fps grid (`round(beat * period * 30) / 30`); camera/FX cadence quantised to 30 fps (`CB2.cfg.quant30`). Structural events (card cut, silence gap, first drop hit, dark ramp, outro) lock to `beats.json`; ordinary hits trail the kick by 0-3 frames like the references (not metronome-perfect).
- **Outro:** plum-tinted monochrome split (3-frame desaturation, white divider growing upward, SUBSCRIBE | LIKE), 1.67 s (`CB2.ui.outro`).
- **QA = side-by-side loop:** `node scripts/cmp3.mjs` renders our frames and builds `out/cmp3/pair_*.png` (LEFT real reference frame 576 -> 1080, RIGHT our 1080x1080 crop, no rescale) + `full_*.png`. Look at every pair at full resolution, write the pixel-level mismatches to `out/cmp3/mismatches_round_N.md`, fix, re-render, repeat (>= 3 rounds). No "video softness" / "approximation" excuses; a final 0.5-0.6 px blur is only allowed if a measurement shows it matches better.
