---
name: short-motion-basics
description: Measured camera, character-motion, editing and world/props rules for the animated Shorts (Remotion + three.js, software GL), learned from the reference Shorts (Japan, Lottery, Memory + Railroads, Tickets), with strict QA gates. Use BEFORE building or changing any scene, shot, character move, costume or prop, and whenever reviewing an agent's output against the references.
---

# Short motion basics (measured from the references) + strict QA loop

## STRICT RULES (no exceptions)
1. **No excuses accepted.** If a result does not match the reference 100 %, it is NOT done: no "good enough", "minor", "not visible at scene distance", "known limitation", pass-rate < 100 %. Send the agent back with the exact mismatch (side-by-side + overlay) and loop. An agent's "done" is never evidence: the lead re-checks at full resolution (crops at 3-6x) and runs the gates.
2. Only the user says a preview passes. Order: PNG stills -> 10 s test -> user approves -> full episode (chunked). Never render video before the user says so.
3. Software GL only (`source env.sh`), never the user's GPU. Only the user's own voice. White Wojak = host/captain only, every other person is a Gray NPC; characters drawn from scratch (vector), no cutouts. No model names in artifacts. Stop only processes you started.
4. Do not wait to be told: if idle, go back to work (resume stopped agents, run gates, fix, re-render).
5. Report defects honestly with frame/second; never hide a known flaw.

## Where the numbers are (all measured; each doc has a recipe section with code constants)
- docs/motion/CAMERA_CATALOGUE.md (shots, moves, lens, follow, rack focus, shot recipe), CAMERA_CURVES.md + src/engine/kit/camera_ref.ts (speed-profile classes, whips, roll, constants)
- docs/motion/CHARACTER_MOTION.md section 13 (final recipe), anim_params.json
- docs/motion/EDITING.md (edit recipe + code change list), edit_spec.json
- docs/motion/WORLD_LOOK.md, PROPS_CHECKLIST.md (34 yes/no items), palettes.json, look_gate.json
- Gates: `bash scripts/motion/run_gates.sh <clip.mp4>` (frames, camera curves, shot catalogue, look gate); char/comparison scripts char_metrics.py + compare_params.py; edit_metrics.py; scripts/char/preview/defect_gate.py (character defects: detached shards, discs, outline weight, gaps, bleed).

## Key measured rules
**Camera**: wide lens (median vertical FOV 76 deg, close-ups 45-55); ~3 shots/10 s; 58 of 61 shots contain a move; moves are real 3D (parallax) ~77 % dolly-like; velocity classes decay 38 / ramp 29 / bell 15 / drift 10 / other 8 % (NOT cubic ease-in-out on every key); whips 0.33 s per side, ~0.28 frame widths, ~2.7 deg roll on ~47 %, peak ~6.7 %W/frame, NO directional blur (shutter 0); NO handheld; ~40 % of frames are near-still holds with a slow creep; follower lag tau 0.22 s with 2*tau feed-forward; rack focus ~9 frames, sigma <= 5.4 px; foreground element in 45 % of shots; clamp camera inside the room.
**Characters (30 fps look)**: bodies are held still (>= 80 % of frames), only face/eyes move; actions are 3-6 frame kicks, optional hold, damped spring settle f 1.3-2.7 Hz zeta 0.4-0.6; NO squash/stretch (takes = 1-frame expression swap held 10-20 frames); arms do NOT swing in walks (hang / carry / rest); arm raise 4 frames outCubic, no overshoot; head turns 4-5 frames inOutSine, torso follows 5-8 frames later; blinks = hard 2-frame flat lines; walk 2.9 steps/s, step 0.4 body heights, ramp ~30 frames, stop <= 3 frames; walking lean <= 4 deg; NO contact shadows.
**Editing**: 3.1 edits/10 s, 77 % dissolves of ~0.28 s (both layers keep moving), 20 % camera-move links, <= 3 % hard cuts (only on an impact); edits cluster on sentence starts, not on word onsets; hard-swap captions; no whoosh grammar; voice 15-20 LU above the bed.
**World/props**: every symbol is a physical object in the world (plaques, gauges, newspapers, signs, screens); no clip-art/confetti/icons/coloured blocks; ink dark violet-brown #1d1626, limbs ~20 px, props 4-9 px, architecture 2-3 px; 2-4 flat tone bands, shadows hue-shifted cool; rim light on 25-50 % of heads; vignette mostly lit, weak per surface; 25-60 props in wide shots.
**Engine pitfalls fixed**: the black "ink specks" were NaN/1e5 in the physical-BRDF specular (guardPhysicalShader in core.ts) and a sub-pixel flag tube; chunk resume needs `[ -e file.ok ]` (empty marker); detach long renders with `setsid nohup`.

## QA loop
1. Study/extract (references: /home/user/ws/r13/ref, frames at 6-30 fps). 2. Build. 3. Stills at several frames, 3x crops of characters, side-by-side with the reference sheets. 4. Run the gates. 5. Fix every failure, re-render, repeat. 6. Only then show the user.
