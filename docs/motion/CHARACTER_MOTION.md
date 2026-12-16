# Character motion in the three reference Shorts (Japan / Lottery / Memory)

Measured with `scripts/motion/char_metrics.py` (CSRT + LK tracking) plus 30 fps frame strips (images in `docs/motion/img/`). Numbers in `anim_params.json`. Hw = head widths. Confidence H/M/L as defined there. Characters are 3D-ish toon figures (huge round head, bean torso, thin tube limbs, hat/hair are real 3D, head ~ 3.5 Hw total height) shot by a moving 3D camera.

## 1. Frame rate (H)
30 fps, every frame new (poses on ones). Global frame diff < 0.3 on 0.2% / 1.0% / 2.4% of frames (japan/lottery/memory). Leg-region energy in a walk (`walk_leg_energy_lottery_f1146-1186.jpg`) never drops below 1.76x static-floor noise. Stillness exists only as long held poses (head-vs-torso speed < 0.25 Hw/s on 74-95% of frames in idle/hold shots; micro drift rms 0.004-0.011 Hw).

## 2. Structure of every action (M)
kick 3-6 frames -> (hold 2-3 frames) -> secondary settle 6-12 frames -> dead still 0.5-2 s. Whole pose-to-pose move 4-10 frames (median 6, 0.13-0.33 s); peak speed 1.4-2.2x mean (cubic in-out like); 0.4-0.9 Hw moves peak 4.8-6.5 Hw/s, 0.2-0.3 Hw moves 1.6-2.1 Hw/s. Ease: lean-in inOutCubic (rms 0.10 vs smoothstep 0.14), return outCubic. Settles are damped springs: f 1.3-2.7 Hz, zeta 0.4-0.6, overshoot 10-37% (worker return 1.5 Hz/0.40-0.58; sit-up scale 1.32/0.53; cheer head 2.3-2.7/0.5-0.57). Landing after fall: f 4-7, zeta 0.7-0.8, <=6% (L).
Images: `lean_in_*`, `cheer_snap_*`, `situp_*`.

## 3. Walk and hop (M)
- Cadence 2.9 steps/s (2.6-3.3): lottery hat-man 1140-1182 bob FFT 3.0 / ACF 3.0 Hz, leg-swing peaks f1155,1164,1175,1182; japan boss 150-182 peaks 154,165,177 (2.7-3.0). Japan worker noisy (1.6-2.3). One head bob per step, p2p 0.066 Hw (0.02-0.08), lateral sway rms 0.009 Hw.
- Skip/hop (memory kid 1008-1042): 1.8 Hz, head p2p 0.77 Hw, speed bursts 4-6 Hw/s.
- Lean: no run in any reference; walking lean 0-8 deg, uncorrelated with speed. Peek lean-in (japan 368-412): head travels 0.9 Hw in 9 frames, torso tilts 40-60 deg, returns in 5, settles in 7.
- Stride length in body heights: NOT determined (est 0.5-0.9, L).

## 4. Reactions (H)
Take = one-frame swap to ring eyes/open mouth/sweat drop (kyle f84, japan f1744, jerry f1544) plus a camera move. Head/torso scale ratio stays 0.971-1.014 through Kyle's take: no squash/stretch. Expression states hold 10-20 frames. Limbs get follow-through only after impacts (japan landing: arms wide f50, half f52, down f54).
Blinks: 2 fully closed flat-line frames, instant open/close, no in-between lids, ~0.1 s; 19-21 frames apart in 2 clips; also used to mask expression switches (jerry f1542-43, memory f2009-10). 3 characters, 5 blinks (M).
Talk: head-vs-torso beats ~0.03 Hw, 1-2 frame attack, 3-5 frame decay on stressed syllables (L).

## 5. Turn, fall (M/L)
Head+hat+body 180 deg turn in ~8 frames (lottery f256-263), head leads torso ~3 frames, slow-fast-fast (by eye). Bike fall: 12-frame lean, 4-frame throw, ground at f377, no bounce, 6% settle, held 16+ frames.

## 6. Ours vs reference
| item | ref | ours |
|---|---|---|
| blink | 2 hard frames, ~0.65 s apart | smooth 0.14 s, every 2.6-4.6 s mean |
| squash on take | 0 | 0.25-0.32, headSquash 1.4, run 0.05 |
| springs | f 1.3-2.7, z 0.4-0.6 | f 6-12, z 0.32-0.5 (4-5x too fast) |
| walk cadence | 2.9 steps/s | clip walk 3.4, run 5.4; film_motion lookout 3.07, captain 2.1 |
| holds | 74-95% still | continuous drift |
| bob | 0.066 Hw/step | ~0.04-0.07 (ok) |
Control (c12_av, 60 fps, `ctrl_run_*`, `control_*`): run-in-place cadence head 2.6-2.9 / feet 2.9-3.3 Hz (matches); head bob p2p 0.041 Hw; idle captain still share 13% (continuous breathing drift) vs ref 74-95%; blink 2 frames at 60 fps (smooth, 4-frame ink dip) vs ref 2 frames at 30 fps hard.

## 7. Re-audit (unused segments)
Held: japan 1736-1771 take rule; memory 1998-2029 blink + settle; jerry bus blink; memory kid hop (new gait found). Failed and corrected: "peak 4.8-6.5 Hw/s" does not hold for small moves (sit-up 1.7 Hw/s) -> made distance dependent. Japan worker cadence disagreed (1.6 vs 2.7) -> range widened, confidence M.

## 8. Round-2 additions (extra uploads: rail, tickets, jar; 6 videos)
**Stride and travel (M).** Static-camera approach of the Lottery hat-man (f1140-1182) measured two independent ways: (a) depth from head scale z = f/(c*w); (b) foot-row stair steps (13-19 px per step) plus horizon fit h = 1.22*(y_foot - 372). Step = 0.34-0.38 body heights (range 0.27-0.43 for vertical fov 40-60 deg), travel speed ramps 0.4 -> 1.3 BH/s over ~30 frames (about 0.9 BH/s^2), and ends in <= 3 frames. At 2.9 steps/s that is a stride (2 steps) of 0.55-0.85 BH. Following-camera clips: bg-ring similarity fit failed (parallax and foreground in the ring); head-vs-torso relative measures work for bob and lean but not for travel. No clean side-on static-camera walk exists in rail/tickets/jar either (checked all contact sheets).
**Blinks (M, n=49 verified events, 6 videos, `blink_events.json`).** Closed frames: 1 frame 27%, 2 frames 61%, 3 frames 12% (mean 1.86 = 62 ms). Hard flat-line eyes, no in-between lids. About 30% are double blinks (3-7 frames apart); other in-shot intervals 10-36 frames. Detector recall is incomplete (it missed lottery f208); every event was checked on frame montages.
**Eye darts / breathing (L).** Pupil-ink centroid in a 62-frame idle: drift 0.1 px/frame, zero discrete darts. Hold shots show 0.03 Hw p2p at 0.7-0.9 Hz = tracker noise: no resolvable breathing.
**Arm raise (L, 1 clip).** Manual keypoints, lottery f1041-1044: left arm 96 -> 145 -> 159 -> 162 deg from hanging, increments 76/49/14/3 deg per frame (outCubic-like), no overshoot, then still. Automatic hand tracking failed twice (blob detector, ink-tip), so walk arm swing is NOT measured; by eye the arms hang or carry props.
**Head turn (L, 1 turn).** Lottery f259-263: visible face fraction 0.54 -> 0.49 -> 0.39 -> 0.34 -> 0.046: the face is gone within 4 frames, after 3 frames of expression lead-in. Second method (torso zipper) failed: lead over torso not numeric. Other turns were not located.
**Run / lean (M).** No run cycle exists in japan, lottery, memory, rail, tickets (contact sheets at 2.5-3 fps examined). Fastest locomotion: memory kid skip 1.8 Hz. Walking lean 0-8 deg, uncorrelated with speed. Falls land without bounce (6% settle); the Japan landing has 4-frame arm follow-through.

## 9. MotionTest10 comparison (`mt10_compare.txt`, `scripts/motion/compare_params.py`)
mt10.mp4 did not exist when I finished; only the first part `out/titanic2/mt10_parts/00000.mp4` (240 frames = 4 s, 60 fps) was complete, so measured values come from it (lookout run, f5-75, `out/mt10_run*` in the study folder: tracker lost the head at f29-35, so only bob is trusted) and the rest from the constants in film_motion.ts/chars.ts. Re-run when the final file exists: `char_metrics.py mt10.mp4 --start 5 --end 75 --seed 40 --head 410,360,800,880 --torso 490,900,1000,1380 --feet 640,1380,1000,1730` then `compare_params.py --metrics <json>`.
PASS: cadence 3.07 steps/s (2.5-3.4); step 0.42 BH (0.27-0.45, at the limit); speed 1.28 BH/s (0.8-1.5); bob p2p 0.047 Hw (0.02-0.10); head gaze spring f=3 z=0.65, arm-back f=3.2, eye pop f=3.5 (<= 3.5), take z=0.35, arm z=0.42.
FAIL, must change:
1. Spring f: brake squash f=7 -> 1.8-2.5; take stretch f=6 -> 2.0; arm point f=4.2 -> 2.5-3.2 (keep <= 3.5).
2. Spring zeta: brake squash 0.32 -> 0.5; take 0.35 -> 0.5.
3. Squash/stretch: brake 0.24, take -0.2, run 0.03 -> 0 (reactions = expression swap + camera, not body deformation); keep at most +-0.02.
4. Lean: run lean 0.15 rad (8.6 deg) at 2.3 m/s -> <= 0.07 rad (4 deg); remove the +-0.016*acc term or cap total at 0.14 rad (8 deg). Measured |lean| 10.6 deg in the render.
5. Blink: mean interval 2.6-4.6 s -> 0.6 s median with 30% doubles; lid must be a hard 2-frame (0.067 s) flat-line, not the 0.14 s triangular ramp (count of closed frames passes only by luck of sampling).
6. Run start/stop: ours accelerates in 0.5 s and brakes over 0.8 s (smoothstep); reference walk ramps over ~1 s and stops in <= 3 frames: use a 1.0 s ramp and a hard stop (L, one clip).
7. Holds (not measurable in the 4 s part): idle must be still >= 70% of frames; the control showed continuous drift (13% still).

## 10. Round 3 (whole mt10, arms, turns, landings, idle)
### 10.1 Whole mt10 (600 frames, 60 fps, true 60 fps motion; refs are 30 fps)
Segments measured with char_metrics.py (`out/mt10_*.json` in the study folder): run f0-125 (LK), hold f160-285, point f290-345, captain close-up f480-599. Results are in `mt10_compare.txt`.
- Run: bob p2p 0.073 Hw PASS; head-vs-torso lean 23 deg mean (tracker: the whole upper body leans; film code 0.15 rad + 0.016*acc) FAIL (ref 0-8). Tracker lost the head at the gauge occlusion (f78: 17 Hw/s spike) so speed is not used.
- Hold f160-285: head still share 31% (ref 74-95%), kicks of 4-6 frames at 60 fps (= 0.07-0.1 s) at 5-6 Hw/s at f166 and f194: ref kicks are 4-10 frames at 30 fps = 0.13-0.33 s. FAIL.
- Point f290-345: arm up in 3 frames at 60 fps (f291-294 = 0.05 s) vs ref 4 frames @30 (0.133 s, outCubic, no overshoot): FAIL. Hold 0.6 s and drop 0.2 s PASS.
- Captain close-up f480-599: bob 0.016 Hw, still 22% (continuous drift); ref close-ups idle with micro drift 0.004-0.011 Hw.
**Exact constants to change in film_motion.ts:** `springTo(t,3.55,0.25,2.25,4.2,0.42)` (point) -> f=5.5, zeta=1.0 (critically damped: 95% in 0.13 s, no overshoot); `springTo(t,5.5,0,1.8,3.2,0.7)` (drop) -> f=5, zeta=1; run lean `0.15*sp + 0.016*acc` -> `0.07*sp + 0.004*clamp(acc,-6,6)` (<= 0.14 rad); squash on brake `spring 7/0.32, 0.24` -> 0; take `springKeys(...,[takeAt,-0.2]...,6,0.35)` -> 0 with the 1-frame expression swap; eyeScale spring 3.5/0.35 -> swap (0 ease); blink -> table below; kicks on head (`headDy` spring f4/z0.4) -> f2.2/z0.5 and duration >= 8 frames at 60 fps.

### 10.2 Arms: walking arms do NOT swing (n=6 walk clips verified on gridded frames)
Frames shown in `img/arms_*.jpg`: (1) japan 150-180 boss walks with one hand on the coworker shoulder (locked), coworker arms hang; (2) lottery 1140-1176 hat-man walk-in: hands fixed at the thighs for 36 frames while the legs scissor; (3) lottery 273-300 hat-man walks away (back view) arms hang; (4) japan 1300-1325 coworker walks to the desk with a card and mug, hands fixed at hip height; (5) tickets 1628-1660 walks carrying a box, hands locked to the box; (6) memory 1008-1040 kid skip: arms bent, hands at the sides, they bounce rigidly with the body (no pendulum). **Rule: arms do not swing; they hang, hold a prop, or rest on something; leg cadence 2.9 steps/s carries the walk.**
Gestures (manual keypoints on gridded crops, every 1-2 frames, precision +-8 deg):
| gesture | clip | arc | timing 30 fps | peak speed | overshoot / follow-through |
|---|---|---|---|---|---|
| cheer arms up | lottery 1041-1044 | 0 -> 162 deg | 4 frames (96,145,159,162) | 76 deg/f | <2%, stops dead |
| hat doff | lottery 1176-1198 | hip -> hat 150 deg, sweep out 75 deg, down | raise 8, hold 2, sweep 4, lower 8 | about 20 deg/f | hat lags hand 2 frames |
| launch V | japan 38-47 | down -> 150-160 | 2 frames, hold 9 with 1-3 deg tremor | n/a | tremor lines f43-45 |
| landing arms | japan 49-54 | wide -> down | 4 frames | n/a | follow-through, no bounce |
| hand to head | memory 2026-2032 | rises under frame | about 6 frames | n/a | none |
| kid skip arms | memory 1008-1040 | rigid, +-6 deg | with hop 1.8 Hz | n/a | none |
| carry box | tickets 1628-1660 | locked | n/a | n/a | n/a |
| mt10 point (ours) | mt10 291-294 | 0 -> ~145 | 3 frames @60 = 1.5 @30 | - | spring z0.42 rings |
Only 5 gesture clips have per-frame arcs; rail/tickets gesture crops missed the arms (camera pushes) and were not annotated: the >= 8 gesture target is NOT met.

### 10.3 Turns (numerics on 2, frame counts on 4: target of 6 measured numerically NOT met)
1. lottery hat-man 180 deg, f256-263: face fraction 0.54,0.49,0.39,0.34,0.046; 3 frames expression lead, 4 frames visible turn, back view held.
2. memory Jerry's brother head roll f2205-2219: LK roll 0 -> -34 deg in 15 frames, increments 1.1,.2,.5,.8,1.6,2.1,2.6,2.9,3.0,3.3,3.5,3.3,3.0,2.5,2.0,1.8,1.3,.6,.2 deg/frame (bell velocity, peak at frame 10 of 15 = ease in-out, close to inOutSine), no overshoot.
3. japan 1316-1330 coworker body turn: front -> profile in 6 frames (f1316-1322), then bends over the desk (by eye).
4. tickets 262-270 head turn left to right (by eye, about 8 frames, tracker gave only -3.5 deg roll).
5. memory 266-300: head swings toward the camera over about 16 frames (by eye).
6. lottery 1176-1196 head tilts with the hat doff (by eye).
Head lead over torso: only measurable in #1 (3 frames of face lead); others not separated from the torso.

### 10.4 Landings and stops (n=5 isolated, springs fitted on 3)
memory bike fall (f373-377): ground contact f377, no bounce, settle 6%, spring f 4.2-6.9 Hz zeta 0.68-0.83 (L); japan chair landing f50: arms decay in 4 frames, head moves up to 0.5 Hw (f48-50), no squash; lottery cheer snap (f1036-1052): head f 2.3-2.7 zeta 0.5-0.57; memory sit-up scale settle f 1.32 zeta 0.53; japan worker lean-in return f 1.5 zeta 0.4-0.58. Hop landings of the memory kid are continuous 1.8 Hz bobbing (head w ratio 0.94-1.06 is the approach, not squash).

### 10.5 Stride/speed (n=1 clip with numbers)
Only the lottery hat-man approach has a static camera and a usable depth cue (see section 8). Other walks (japan 150, memory 266, tickets 1628) have moving cameras; rigid-flow compensation gave no reliable depth, so step length and speed ramps from them are NOT measured. Target of >= 5 clips NOT met.

### 10.6 Idle holds (20 windows, 5 videos)
`idle_rows2.json` (study/out): in 20 shots with slow cameras, the character region is almost never pixel-identical: residual after rigid register 1.4-8.9 gray levels (median 3.0); rigid image shift median 1.2 px/frame (0.3-3.5 px at 1080 wide, = 36 px/s): there is always slow camera drift plus mouth/eyebrow swaps. Head-vs-torso still share (74-95%, micro drift 0.004-0.011 Hw) was measured only on 4 clips (section 1). So: **idle = body held still, camera drifting about 1 px/frame, face swaps on beats**. Our mt10 hold: head still 31%, drift 0.05 Hw.

## 11. Animation recipe (paste-ready; seconds at 30 fps references, convert frames with /30)
```ts
// frames are reference frames @30; keep them as seconds so 60 fps output still follows the same time
export const REC = {
  fps: 30, // poses change on ones; motion is continuous
  idle: { stillShare: 0.85, microDriftHw: 0.008, kickFrames: [4, 10], holdS: [0.5, 2.0], spring: { f: 1.8, z: 0.5 } },
  walk: { stepsPerS: 2.9, stepBH: 0.38, speedBH: 1.15, rampS: 1.0, stopFrames: 3, bobHw: 0.066, leanDeg: 4, armSwing: 0 /* arms hang/hold */ },
  turn: { frames: 8, faceLeadFrames: 3, ease: 'inOutCubic', headRollFrames: 15, rollEase: 'inOutSine', overshoot: 0 },
  take: { mechanism: 'expressionSwap1Frame', holdFrames: [10, 20], squash: 0, stretch: 0, spring: null },
  point: { raiseFrames: 4, ease: 'outCubic', spring: { f: 5.5, z: 1.0 }, holdS: [0.5, 2], dropFrames: 6 },
  talk: { headBeatHw: 0.03, attackFrames: [1, 2], decayFrames: [3, 5] },
  blink: { closedFrames: [1, 2, 2, 3], weights: [0.27, 0.61, 0.12], doubleShare: 0.3, intervalS: [0.3, 1.2], lid: 'hard' },
  sit: { kickFrames: 8, settle: { f: 1.3, z: 0.53 }, scaleOvershoot: 0.14 },
  fall: { leanFrames: 12, throwFrames: 4, bounce: 0, settlePct: 0.06, spring: { f: 5, z: 0.75 }, holdFrames: 16 },
  landing: { armFollowFrames: 4, squash: 0 },
};
```
Confidence: idle/walk cadence/blink M; turn, point, sit, fall L-M (n=1-3). Not-measured parameters keep the reference-compatible defaults above and must be validated by char_metrics.py on a render.

## 12. Round 4 additions (the four open targets)
### 12.1 Gesture arcs: now 8 clips
New (annotated by hand on gridded 30 fps frames, `img/arms_tickets_phone_*`, `arms_tickets_shrug_*`, `arms_rail_paper_*`):
| gesture | clip | timing (30 fps) | notes |
|---|---|---|---|
| pick up phone | tickets 1483-1488 | hand grabs receiver f1484, receiver lifts desk -> face in 4 frames (f1485-1488), then camera pushes in | receiver and cord follow 1-2 frames late (follow-through), no overshoot |
| arm shrug / spread | tickets 91-96 | hands together f93, arms out wide f94, half f95, down f96: out-and-back in 3 frames | a 1-frame extreme (f94) - 'pose snap', no spring |
| lower newspaper | rail 1000-1010 | paper held up f1000-1004, drops 8 frames (f1004-1012) while the head tilts down 5 deg | paper accelerates (inCubic-like), face swaps to ring eyes at f1010 |
Together with section 10.2 that is 8 gesture clips (cheer, hat doff, launch V, landing arms, hand to head, phone, shrug, paper) + 6 walks with locked arms. Precision +-8 deg / +-1 frame. Common rule: arm moves are 2-8 frames, either a hard 1-2 frame snap or outCubic, no spring ringing; props lag the hand 1-2 frames.

### 12.2 Turns: now 6 numeric (head vs torso, CSRT boxes in head widths, 30 fps; `turns2.json`, `img/turns_numeric_overlays.jpg`)
| # | turn | head duration | torso starts after head by | shape |
|---|---|---|---|---|
| 1 | lottery hat-man 180 (face fraction) f256-263 | 4 frames visible (+3 expression lead) | body/hat swing together with the head (0-1 frame) | slow-fast-fast then hold |
| 2 | memory Jerry's brother head roll f2205-2219 | 15 frames, 34 deg | torso static | bell velocity, peak at frame 10/15, inOutSine, no overshoot |
| 3 | japan coworker turns into the room f1318-1338 | head relative to torso 0.05 -> 0.7 Hw in 4 frames (f1320-1323); head dx 40,60,57,28 px/f | torso starts 5 frames later (f1325), 14 frames to complete | head: fast snap; torso: accelerating (dx -22 -> -86 px/f) |
| 4 | japan worker lean toward phone f374-381 | 5 frames, 0.5 Hw (peak 0.22 Hw/f), return f385-389 | torso leaves 8 frames later on the return | head leads, torso lags |
| 5 | japan boss/worker head turn f177-180 | 4 frames, 0.25 Hw, hold 14 frames, return 2 frames | torso static (0) | snap with hold |
| 6 | lottery hat doff bow f1186-1190 | head drops 1.1 Hw / moves 0.64 Hw sideways in 5 frames, stays | torso static | outCubic-like |
**Rule: the head leads. A head turn is 4-5 frames (snap or slow-fast), then holds 0.5-2 s; the torso, when it follows, starts 5-8 frames after the head and takes 10-15 frames, accelerating.** Head-vs-torso lead = 5 and 8 frames (#3,#4), 0-3 frames face lead (#1), #2/#5/#6 torso static. Confidence M (n=6, CSRT; #3 and #4 show tracker noise +-0.05 Hw).

### 12.3 Stride and speed: 5 clips (depth from head scale z = f/(c*w), foot/bob cadence; `stride2.json`)
| clip | camera | step (BH) | speed (BH/s) | ramp-up / stop (frames) |
|---|---|---|---|---|
| lottery hat-man approach f1140-1182 | static | 0.34-0.38 | 0.4 -> 1.3 | 30 / 3 |
| lottery hat-man away f266-306 | static | 0.31 (cadence 2.9 assumed; FFT gave 4.5, ACF 2.1) | 0.9 mean, 1.5 peak | 40 (still accelerating at the door) / 0 |
| japan coworker walk-in f1300-1322 | slow dolly | 0.55 (cadence 3.6) | 2.0 mean, 2.8 peak | 5 / 17 (decelerates into the desk) |
| memory kid skip f1008-1042 | following | 0.80 per hop (1.7 Hz) | 1.3 mean, 3.0 peak | 10 / 24 |
| japan boss+worker walk-away f150-182 | following | 0.66 (cadence 1.8-2.7, doubtful) | 1.2 mean, 3.3 peak | 32 / 0 |
**Rule: walking step 0.3-0.55 BH at 2.9-3.6 steps/s (median 0.4), speed 0.9-2 BH/s, ramp-up 5-40 frames (typically 30), stops either abruptly (<=3 frames) or by 17-frame deceleration. Skip is 0.8 BH per hop at 1.7 Hz.** Confidence L-M: head size is assumed constant (depth) and the fov estimate gives +-25%.

### 12.4 Idle head-vs-torso: now 15 windows (`idle_headtorso.json`, `img/idle_headtorso_boxes.jpg`)
11 new windows (japan 416/819, jar 753, lottery 1/774, memory 1641/1797/2020/2166, rail 821/1383) with head box and body box registered by CSRT, relative speed < 0.25 Hw/s counted as still; plus 4 earlier. Still share: median 0.89 (10th-90th percentile 0.50-0.99) over 15; new 11: median 0.91, mean 0.79. Micro-drift rms 0.007-0.05 Hw (median 0.027), peak-to-peak 0.02-0.22 Hw. Low outliers are tracker/walker windows (japan 819: 0.35; rail 821: 0.25 where the character sips tea). **Rule: a talking/waiting character is held: >= 80% of frames with head-vs-torso speed < 0.25 Hw/s, drift rms <= 0.03 Hw.** Confidence M.

## 13. Final recipe (supersedes section 11; confidence per entry; frames are 30 fps, divide by 30)
```ts
export const REC = {
  fps: 30,                                                        // H
  idle:  { stillShare: 0.89, driftRmsHw: 0.027, kickFrames: [4, 10], holdS: [0.5, 2.0] },           // M (15 windows)
  walk:  { stepsPerS: 2.9, stepBH: 0.4, speedBH: [0.9, 2.0], rampFrames: 30, stopFrames: 3, bobHw: 0.066, leanDeg: 4, armSwing: 0 }, // M; step L-M
  skip:  { hz: 1.7, stepBH: 0.8, headP2pHw: 0.77 },                                                  // M (1 clip)
  turn:  { headFrames: [4, 5], torsoLagFrames: [5, 8], torsoFrames: [10, 15], faceLeadFrames: 3, rollFrames: 15, ease: 'inOutSine', overshoot: 0, holdS: [0.5, 2] }, // M (n=6)
  take:  { mechanism: 'expressionSwap1Frame', holdFrames: [10, 20], squash: 0 },                    // H
  point: { raiseFrames: 4, ease: 'outCubic', spring: { f: 5.5, z: 1.0 }, holdS: [0.5, 2], dropFrames: 6 }, // L-M (cheer arc n=1; mt10 constants)
  grab:  { frames: 4, propLagFrames: [1, 2], ease: 'outCubic' },                                    // L (phone, paper)
  shrug: { outFrames: 1, backFrames: 2, hold: 0 },                                                  // L (1 clip)
  talk:  { headBeatHw: 0.03, attackFrames: [1, 2], decayFrames: [3, 5] },                           // L
  blink: { closedFrames: [1, 2, 3], weights: [0.27, 0.61, 0.12], doubleShare: 0.3, intervalS: [0.3, 1.2], lid: 'hard' }, // M (n=49)
  sit:   { kickFrames: 8, settle: { f: 1.3, z: 0.53 }, scaleOvershoot: 0.14 },                      // L-M
  fall:  { leanFrames: 12, throwFrames: 4, bounce: 0, settlePct: 0.06, spring: { f: 5, z: 0.75 }, holdFrames: 16 }, // L-M
  landing: { armFollowFrames: 4, squash: 0 },                                                       // L-M
  settleSpring: { f: [1.3, 2.7], z: [0.4, 0.6] },                                                   // M
};
```

## 14. Not determined (after 4 passes)
Head size is assumed constant for depth in stride; arm angles are +-8 deg by eye; no clean side-on static-camera walk exists; true breathing and eye darts are below tracker noise; the new constants in film_motion.ts (point f2.8/z0.5, lean 0.07) are not yet verified on a render (waiting for mt11).
