# EDITING language of the reference Shorts -- measured on five videos

Sample: japan 60.5 s, lottery 57.7 s, memory 77.8 s, railroads 65.2 s, tickets 63.3 s (1080x1920, 30 fps), 324 s, 101 edits. Control: our `out/titanic2/c12_av.mp4` (10 s, 60 fps).
Numbers: `edit_spec.json`. Reproduce on any mp4: `python3 scripts/motion/edit_metrics.py VIDEO.mp4 --words words.json --stems DIR --gm-cache gm.npy --out r.json [--sensitive] [--strips DIR]`.
Reports: `edit_reports/` (per video, pooled, alpha curves, narration correlation). Manual ground truth + recall: `edit_ground_truth.json`. Frames: `edit_examples/`.
Frames are at 30 fps unless "@60". An EDIT = a cross-dissolve, a hard cut, or a camera-move link (the picture is a different scene after it). In-world camera moves with no picture discontinuity are not edits.

## 0. Detector quality (the previous 85 % recall is replaced)
Ground truth was written by eye: 6 fps contact sheets of the WHOLE of all five videos, 30 fps strips of every ambiguous candidate (`edit_examples/memory_slow_dissolve_and_false_positives.jpg`, `tickets_soft_dissolves.jpg`, `railroads_links_vs_continuous.jpg`), and all 8 low-motion stretches > 3 s checked at 6 fps. GT = 98 edits.
Recall (strict): japan 1.00, lottery 1.00, memory 1.00, railroads 1.00, tickets 0.89 (misses F1190, F1238) = 96/98; `--sensitive` 97/98. Precision strict: 1.00 / 0.93 / 1.00 / 0.75 / 1.00 (false links are continuous camera sweeps on railroads and one on lottery; sensitive mode drops precision to 0.67-0.74).
What was fixed: memory F150, F1062 (a 24-frame slow dissolve), F1328, tickets F838/F891/F951 (low-contrast or static-camera dissolves found by the sharpness-dip pass), memory F237 (a bulb flare, rejected because the pictures before and after correlate 0.66), links inside fast motion.
Independent audit windows (6 s each, seeds not used in design: japan 287, lottery 1160, memory 56 / 1205, tickets 859, railroads 898 / 1681): no missed edit in any window I looked at; in sensitive mode 2 false links (railroads F1002, F1733).
Remaining blind spot: a dissolve between near-identical pictures with a moving camera (tickets F1190).

## 1. Pacing
* Edit rate 3.11 per 10 s pooled (japan 3.8, memory 3.34, railroads 3.07, tickets 2.69, lottery 2.6): the three-reference figure (3.16) holds on the new two. Median shot 2.2-2.8 s.
* Curve over normalised time (edits per 10 s, deciles): 3.0, 3.8, 4.4, 3.1, 4.4, 2.3, 1.8, 4.0, 2.1, 2.2. By beat: hook (0-15 %) 3.7, setup (15-40 %) 3.8, escalation (40-80 %) 2.8, payoff (80-100 %) 2.35. First edit at 0.8-1.2 s in japan/memory (5.9 s in lottery). Rank correlation of edit count with position in the video -0.20 (106 three-second windows).
* Narration energy: edit count per 3 s window vs voice level rho = -0.06, vs words per second -0.09, vs camera speed +0.16. Density does NOT follow narration energy or speed; it follows story position (dense hook/setup, sparser payoff). Narration is flat: mix level -16.6..-17.7 dB, 3.2-3.8 words/s in every decile.
* Camera activity differs a lot between videos: moving frames 49-80 %, median speed 1.3 (lottery) .. 6.2 px/f (railroads). The control (87 %, 6.1) is inside the railroads value, so camera speed alone is NOT a discrepancy (correcting my earlier claim).

## 2. Transition kinds
| kind | share (pooled / japan, lottery, memory, railroads, tickets) | duration | look |
|---|---|---|---|
| cross-dissolve | 77 % / 19,11,21,14,13 edits | median 8.5 f (p10 5.7, p25 6.25, p75 10, p90 12); japan 6, railroads 8, lottery 9, memory 10, tickets 10 = 0.19-0.40 s | both layers keep moving; incoming shot is composition-matched; sharpness at mid 0.56-0.65 |
| camera-move link | 20 % / 1,4,5,6,4 | median 13 f (5-25, one 59) | tilt/pan whip through the next scene, push/zoom-through into an object, object or body passing the lens, page-flip/frame wipe, fade through black or flash; peak speed 72-117 px/f, sharpness 0.22-0.6 |
| hard cut | 3 % / 3,0,0,0,0 | 1 f | only on an impact beat (japan F36 hammer hit) |
No glitch/rewind, no caption-synchronised flashes, no pure blur whip used as a cut.
Frame evidence: `dissolve_ref_vs_control.png`, `cut_and_links.png`, `memory_link_chains.png`, `japan_nondissolve_events.png`, `railroads_links_vs_continuous.jpg`.
The three-reference mix holds on railroads and tickets, except that links are 30 % / 24 % there (vs 4-27 %) and the direction-continuity result is weaker (below).

## 3. Alpha curve (motion compensated, 75 dissolves)
Method: for each dissolve take the layer-A frame before it and the layer-B frame after it, advance A along its own pre-dissolve camera velocity (translation + zoom) and B backwards along its post velocity, fit alpha per frame by least squares, then fit candidate easings with free start and length.
Result: linear in 60 of 75 (80 %), smoothstep 8, sine 4, ease-out cubic 3; median RMSE of the linear fit 0.019 (alpha units). Typical curve for L = 8: 0.09 0.18 0.28 0.38 0.47 0.58 0.69 0.78 0.88... i.e. alpha_k = k/(L+1), first blended frame 0.05-0.10. No easing; the camera of both layers keeps moving through the ramp. All 75 curves: `edit_reports/alpha_curves.json`. Residual of the blend model is 0.12-0.86 of the best single-endpoint error (median 0.55), so the blend model explains the frames.

## 4. Linking and direction continuity
Camera velocity before and after an edit points the same way (within 45 deg) in 51 % of the 31 edits with motion on both sides (chance 25 %): japan 57 % (n 7), lottery 50 % (4), memory 57 % (7), railroads 62 % (8), tickets 20 % (5). So: a moderate tendency, not a rule; tickets does not follow it. Objects, shapes and brightness are matched across the edit (round vignette -> round shirt, rectangle -> rectangle, white -> white).

## 5. Edits vs narration
* Word onset: edit start within 40 ms of a word onset 26-29 % (random 28-32 %); dissolve centre within 1 frame of a caption change 33 % (random 26 %, n 49). Edits are not on words.
* Sentence structure: the edit centre lies within 0.5 s of a sentence start in 50 % of the 101 edits (random 27 %: japan 52/28, lottery 33/20, memory 65/30, railroads 45/30, tickets 53/23) and within 0.5 s of a clause start in 70 % (random 50 %). The "pivot" is the sentence, not the word.

## 6. Captions
Hard swap, no pop/scale/fade; pure white; stem 11.5-12 px; near-black outline about 3 px plus soft shadow (about 10 px); text height 54 px incl. descender; centred; y 0.703-0.706. On screen 99.8 %. 2.15-2.51 captions/s, 1.45-1.62 words each, hold median 0.33-0.37 s (p10 0.17, p90 0.65). Onset: -45 ms vs Whisper word start, 0..+2 frames vs voice-energy onset. Speech 201-228 wpm.

## 7. Sound
Integrated -14.0 LUFS (lottery -15.1), voice 15.2-19.9 LU above the bed, 3 s loudness range 3.1-4.6 LU, near mono.
Discrete SFX (whoosh/hit on the non-voice stem after removing the stationary bed per frequency bin with a 3 s running median): 7-29 per minute (railroads 7.4, japan 21.8, tickets 21.8, lottery 24.9, memory 29.3). Edits with a whoosh or hit within -0.25..+0.40 s: japan 17 %, lottery 33 %, memory 19 %, railroads 5 %, tickets 12 % = 17 of 101 (17 %) against 20 % at random times. So whooshes and hits exist but are NOT tied to edits; there is no cut-whoosh grammar.
Band balance by stem (dB re total): reference VOICE 20-120 Hz -19.6..-17.9, 500-2k -10.1..-7.6, 2-5k -17.1..-14.9, 5-12k -12.7..-11.7; reference BED 20-120 -7.1..-3.0, 500-2k -7.0..-3.0, 2-5k -14.7..-10.0, 5-12k -21.4..-13.9.

## 8. Control vs references (numeric discrepancies)
| metric | references | control | verdict |
|---|---|---|---|
| dissolve length | median 8.5 f@30 = 0.28 s (p10-p90 0.19-0.40) | 3 f@30 = 0.10 s (D = 0.08) | WRONG, 2.8x too short |
| dissolve pre-roll | both layers moving | incoming rig clamped at t = 0 (`local()`), static during overlap | WRONG |
| alpha curve | linear | linear (`remap`) | OK |
| hard cuts | 3 % of edits, impact only | 2 of 4 = 50 %, one a jump to closer framing | WRONG |
| camera links | 20 % | 1 of 4 | low |
| edits per 10 s | 2.6-3.8 | 4.0 (10 s sample) | high; median shot 1.3 s vs 2.2-2.8 s |
| edit placement | sentence/clause starts (50 %/70 %); not on words | every edit on a word onset (4/4 within 40 ms) | rule differs |
| edit SFX | 17 % of edits have a whoosh/hit (random 20 %) | 3 of 4 (75 %) | too cut-locked |
| captions per s | 2.15-2.51 | 1.8 | low (speech rate) |
| speech | 201-228 wpm | 174 wpm | too slow |
| caption look | 54 px, y 0.703-0.706, hard swap | 56 px, 0.704, hard swap | OK |
| caption onset | 0..+2 f vs voice | +37 ms vs word | about 1 f late |
| loudness | -14.0 (-15.1) LUFS | -13.5 | OK |
| voice minus bed | 15.2-19.9 LU | 17.5 | OK |
| 3 s loudness range | 3.1-4.6 LU | 1.9 LU | too flat |
| VOICE band 20-120 Hz | -19.6..-17.9 | -10.0 | +8 dB too much low end in the voice |
| VOICE band 500-2k | -10.1..-7.6 | -11.3 | 1.5-3.6 dB low |
| VOICE band 2-5k / 5-12k | -17.1..-14.9 / -12.7..-11.7 | -12.6 / -10.2 | 2.3-4.5 / 1.5-2.5 dB too bright |
| BED band 2-5k | -14.7..-10.0 | -16.1 | 2-5 dB dull; other bed bands inside the range |

## 9. Edit recipe for a 60 s Short
| item | count / value | notes |
|---|---|---|
| edits total | 19 (16-23) | 3.1 per 10 s |
| cross-dissolves | 15 (12-18) | alpha_k = k/(L+1); L = 17 frames @60 (0.28 s), range 11-24 (0.19-0.40 s); both shots moving during the overlap |
| camera links | 4 (2-6) | L = 26 frames @60, range 10-50; push into an object, tilt/pan through white/blur, lens-pass wipe; end previous shot moving toward the link, start next already moving about the same direction |
| hard cuts | 0 (max 1) | only on an impact beat |
| edits by time | 0-9 s: 3-4; 9-24 s: 5-6; 24-48 s: 6-8; 48-60 s: 2-3 | first edit within 0.8-1.5 s |
| placement | 50-65 % of centres within 0.5 s of a sentence start, 70 % within 0.5 s of a clause start | do not snap to word onsets |
| captions | 2.2-2.5 per s, mean 1.5 words (1-3), hold >= 0.17 s, hard swap, white 54 px (78 px Inter Black), outline ~3 px, y 0.704, onset = voice onset (lead 0.03 s) | |
| voice | 205-225 wpm | |
| mix | -14.0 LUFS, voice 15-20 LU over bed, 3 s range 3-4.6 LU, SFX not cut-locked | |

## 10. Code-level change list for our engine
`src/films/titanic2/film_scratch.ts`
1. line 62 `const D = 0.08` -> `const D = 0.28` (allow `Shot.dissolveLen?: number`, 0.19-0.40, used in `shotsAt()` lines 434-435 in place of D). `remap` is already linear, which matches the measured alpha curve; keep it.
2. line 79 `local = (rig, a) => (_f, t) => rig(Math.max(0, t - a))`: remove the clamp for the incoming shot (allow t down to -D/2) so the incoming camera is already travelling during the overlap; make `act` run for t < s.a by the same amount and let the outgoing shot continue past s.b by D/2 (it already does via `outD`).
3. Make every edit a dissolve: set `dissolve: true` on all shots (lines 360, 375, 383 have it, the rest are hard cuts); keep at most one hard cut per 30 s and only on an impact (e.g. the iceberg strike).
4. Add `Shot.link?: 'push' | 'tilt' | 'wipe'` for 20 % of edits (about 4 per 60 s): previous shot ends with a push into an object (zoom 3-4 %/frame@30 for 10-25 frames) or a tilt at 70-100 px/frame@30 with blur, next shot starts from the matching shape/colour, already moving in the same direction.
5. Header rule "Every cut sits on a word" (line 3) -> "Edit centres sit on sentence starts (>= 50 % within 0.5 s) and clause starts (70 %); not forced onto word onsets". Pace: 19 edits per 60 s using the segment counts in section 9; the current 10 s clip has 4 per 10 s with a median shot of 1.3 s, so lengthen shots to 2.2-2.8 s.
`src/Captions.tsx` (+ `src/engine/kit/planner.ts groupCaptions`)
6. `DEFAULT_CAPTIONS.lead` 0 -> 0.03; keep `words: 0`, `maxWords: 3`, `minHold: 0.2` -> 0.17; keep pop 0, size 78, y 0.704, hard swap (all match). The 1.8 captions/s is caused by the 174 wpm voice, not the grouping: slow speech cannot reach 2.4/s.
`scripts/kit_audio` (`mix.py`)
7. `process_voice` (line 36): `hp=70` -> 110 Hz, order 4; curve `[60,200,350,1000,3000,5000,9000,16000]: [-3,0,-1.2,0,1.8,2.0,0.8,-3]` -> `[-8,0,-1.2,+2.5,-1.5,-2.5,-2.5,-4]` (voice 20-120 Hz -8 dB, 500-2k +2.5 dB, 2-5k -3 dB, 5-12k -2.5 dB); iterate with `edit_metrics.py --stems` until the voice stem bands are within 1.5 dB of section 7.
8. `compress(... ratio=2.4 ...)` -> 1.8 and modulate `bed_rel_lu` by section (hook -1.5 LU, payoff +1.5 LU) to reach a 3 s loudness range of 3-4.6 LU (control 1.9).
9. `mix_film(... p_cut=0.35 ...)` -> `p_cut=0.0`; keep `sfx_per_min` but place hits/whooshes on narrative beats, with 7-29 discrete events per minute, not on edits.
10. Bed: +3 dB shelf at 2-5 kHz (control bed -16.1 vs -14.7..-10.0). No change to the other bed bands.
11. Voice: render at 205-225 wpm (time-stretch about x1.2 or a faster TTS rate).

## 11. Method
30 fps decode, 135x240 grey. Per frame: Farneback flow residual after motion compensation, global tx/ty/scale from an affine flow fit, Laplacian-variance sharpness. Events = residual runs (two thresholds) + sharpness-dip runs (slow camera, <= 16 frames) + fast-move runs (sensitive mode). Dissolve = blend model beats both endpoints at >= 2 intermediate frames, or a sharpness dip between two different pictures (structure correlation < 0.35, colour histogram distance > 0.30). Flash/bloom rejected when the pictures before and after correlate > 0.5. Cut = single frame, residual >= 18 and > 1.5x neighbours with a colour change. Link = fast move >= 5 frames ending in a different scene (hist > 0.5).
