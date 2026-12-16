# Camera curves (round 13, CAMERA-CURVES)

Measured on the three references (japan 60.5 s, lottery 57.7 s, memory 77.8 s; second pass adds railroads 65.2 s, tickets 63.3 s, jar 64.8 s; 1080x1920, 30 fps). Reproduce with
`scripts/motion/cam_metrics.py` (any mp4 -> JSON) and `scripts/motion/cam_compare.py` (PASS/FAIL against the references).
Python needs cv2: `/home/user/ws/r13/venv/bin/python`. Raw per-frame signals of the references are in `docs/motion/ref_signals/*.npz`
(`lay[k] = [layer A, ring layer R] x [tx, ty (px of a 270-wide frame), ln scale, roll deg, inliers]` for frame k -> k+1; `d1` = colour-histogram
change; `vig`, `sharp`). Study scratch (plots, sheets) is in `/home/user/ws/r13/study/camera-curves/` (`shots_*.png` = every shot's cumulative zoom/pan/roll; `sheets/*.jpg` = 6 fps contact sheets of all three videos).

## 0. How it was measured, and how accurate it is
* Per frame pair at 270x480 (the subtitle band 62-78 % of the height is masked): Lucas-Kanade features, forward-backward check, RANSAC similarity transform
  (tx, ty, ln scale, roll about the frame centre). Layer A = dominant plane, layer R = features in the outer ring only (background). Phase correlation
  was tried as a cross-check and is useless here: it locks onto the static subtitles, so it was dropped for that reason (with the mask it agrees on slow moves).
* Accuracy on synthetic known transforms applied to reference frames (60 trials, incl. 9 and 19 px blur): translation RMS 0.02-0.03 px of 270 (= 0.1 px at 1080),
  ln scale 0.0002, roll 0.017 deg. Real error is dominated by parallax/character motion, not by the tracker.
* Units below: **%W/frame** = percent of the frame width per 30 fps frame (x30 for per second); `v_img` = RMS displacement of the whole image from translation + zoom + roll
  (`sqrt(tx^2+ty^2+(z^2+r^2)*0.347)`), the one scalar "how fast is the picture moving".
* Boundaries: colour-histogram change >= 0.25 (runs, +-2 frames excluded). Shots = valid runs >= 15 frames (63 moving shots in total, 39 fast events).
  Not all hidden boundaries are separable from fast moves; see section 9.
* Looked at: all 30 contact sheets at 6 fps (30 s-range each), 30 fps sheets for japan 0.9-2.5 s and lottery 1.0-2.9 s, full-res frames of japan 25.1-25.3 (zoom whip), japan 44.3 (pan whip), memory 0.8-1.5.

## 1. Headline findings (first pass numbers use the three primary references; sections 5-17 are the second pass over six)
1. **The references have no handheld.** Above 1 Hz the quietest windows hold 0.6 px (1-3 Hz) and 0.04 px (3-8 Hz) at 1080 wide, roll 0.02 deg / 0.004 deg. The 0.3-1 Hz "sway" cannot
   be separated from the authored moves (every shot moves; there are almost no holds), but in the smoothest shots the residual of a degree-5 fit is 0.2-0.8 px, and the hold-like plateaus (lottery 28.4-32.3, memory 67.9-70.5) show 1-2 px wiggles from characters, not a sway. The camera is an authored smooth path.
2. **Moves are not symmetric ease-in-out.** 40 % of moving shots are "decay" (fastest at the first frame, ease-out to ~0.05 of the peak), 29 % "ramp" (almost still, then accelerates into the cut), 16 % "bell", 8 % near-constant drift, 8 % other. Peak speed is 3-4x the mean.
3. **Whips are not blurred.** Estimated shutter fraction on 15 fast-move peak frames: median 0.02, p90 0.14 (blur length = fraction x px/frame). Full-res frames at 8-13 %W/frame are crisp (japan 25.17, 44.6).
4. Fast moves are the norm: 13-15 per minute (lottery, japan), 8 (memory), peak 3.6-13 %W/frame; they are big camera travels (zoom x2-x5 or 0.5-1 frame of pan), often with roll.

## 2. Per-video values (whole video) and 10 s-window distribution
| metric | japan | lottery | memory | ctrl c12_av | 10 s windows mean | p10 | p90 |
|---|---|---|---|---|---|---|---|
| cuts_per_min | 28.8 | 23.9 | 25.4 | 42 | 26.1 | 12 | 37.2 |
| v_img p50 (%W/f) | 0.809 | 0.17 | 0.244 | 0.687 | 0.468 | 0.095 | 1.05 |
| v_img p90 | 2.92 | 2.39 | 1.8 | 1.4 | 2.34 | 0.93 | 3.82 |
| v_img p99 | 6.8 | 5.84 | 6.75 | 6.43 | 5.21 | 2.49 | 9.72 |
| zoom speed p90 (%/frame) | 3.93 | 2.2 | 1.82 | 1.56 | 2.67 | 0.80 | 5.01 |
| pan speed p90 (%W/frame) | 1.57 | 1.53 | 1.27 | 1.2 | 1.48 | 0.43 | 2.43 |
| roll speed p90 (deg/frame) | 0.201 | 0.214 | 0.191 | **0.606** | 0.205 | 0.108 | 0.341 |
| share of time v_img < 0.25 | 0.14 | 0.61 | 0.50 | 0.22 | 0.43 | 0.09 | 0.74 |
| share of time v_img > 3 | 0.095 | 0.077 | 0.04 | 0.028 | 0.072 | 0 | 0.153 |
| fast events / min | 14.9 | 14.5 | 7.7 | 6 | 11 | 0 | 19.2 |
| handheld 1-3 Hz, quiet window, px@1080 | 0.55 | 0.79 | 0.54 | **2.15** | 1.19 | 0.25 | 3.68 |
| handheld 3-8 Hz px | 0.040 | 0.035 | 0.056 | 0.062 | 0.078 | 0.020 | 0.144 |
| roll 1-3 Hz deg | 0.035 | 0.022 | 0.016 | **0.075** | 0.036 | 0.005 | 0.074 |
| roll 3-8 Hz deg | 0.0035 | 0.0019 | 0.0030 | 0.0097 | 0.0052 | 0.0011 | 0.013 |
| vignette (corner/centre luminance) | 0.85 | 0.85 | 0.56 | 0.80 | 0.75 | 0.47 | 1.01 |
| sharpness (p97 gradient/contrast) | 6.6 | 7.4 | 4.8 | 5.0 | 6.4 | 4.5 | 8.8 |

## 3. Moving shots (pooled 63; mean / p10 / p90)
| quantity | mean / p10 / p90 |
|---|---|
| shot length (s) | 2.46 / 0.73 / 4.72 |
| peak v_img (%W/f) | 3.61 / 0.81 / 6.62  (= 108 / 24 / 199 %W per s) |
| mean v_img (%W/f) | 1.03 / 0.28 / 1.88 |
| peak / mean | 3.95 / 1.78 / 6.47 |
| time of peak / shot length | 0.44 / 0.00 / 0.99 (bimodal: decay peaks at 0, ramp at 1) |
| speed at start / peak | 0.48 / 0.03 / 0.93 |
| speed at end / peak | 0.36 / 0.02 / 0.90 |
| net zoom (%) | +53 / -38 / +111 |
| net pan (%W) | 28 / 2.6 / 67 |
| net roll per shot (deg, abs) | 3.8 / 0.18 / 8.8 |
| overshoot of the end (fraction of the move) | 0.057 / 0 / 0.25 (21 % of japan shots, 7 % lottery, 20 % memory overshoot by > 4 %: e.g. japan 47.8-49.3 zoom +105 then back to +83) |

### Velocity profile classes (class share japan / lottery / memory / pooled)
decay 43 / 26 / 48 / **40 %**; ramp 22 / 42 / 24 / **29 %**; bell 13 / 21 / 14 / **16 %**; drift 17 / 0 / 5 / **8 %**; other the rest.
Median normalised speed v/v_peak at u = 0, .1, ... 1 of the shot (tables in `study/camera-curves/class_curves.json`, with p25/p75):
| class | n | speed curve |
|---|---|---|
| decay | 25 | 1.00 .79 .62 .41 .25 .14 .09 .09 .08 .06 .06 |
| ramp | 18 | .05 .08 .09 .09 .07 .10 .16 .16 .38 .88 .81 |
| bell | 10 | .10 .20 .43 .27 .30 .26 .15 .19 .14 .06 .06 (broad, plateau-ish; accel ~ 0.2-0.3 of the move, decel ~ 0.5) |
| drift | 5 | .77 .86 .86 .87 .82 .96 .96 .90 .87 .77 .71 |
Decay ~ ease-out with exponent 3.5 on position (v ~ (1-u)^2.5) and a floor of 0.05 v_peak at the end (it never fully stops: the shot ends moving at ~5 %). Ramp: still for 70 % of the shot, then the speed rises 0.16 -> 0.38 -> 0.88 in the last 30 %.
Accel ramp of a decay is 0 (the shot starts at peak speed because the previous shot's whip carries over); decel ramp is ~0.5 of the shot. The classic ease-in-out cubic (tpk 0.5, v0 = v1 = 0, peak/mean 3.0) matches only the "bell" class (16 %).

## 4. Fast moves / whips (39 events, v_img > 3.5 %W/f for >= 4 frames)
| quantity | mean / p10 / p90 |
|---|---|
| peak v_img (%W/f) | 7.7 / 3.6 / 13.3 (max 21 %W/f = 630 %W per s) |
| duration above half peak (s) | 0.52 / 0.22 / 0.95 |
| total duration (s) (v_img > 2) | 0.64 / 0.29 / 1.14 |
| time of peak / duration | 0.45 / 0.19 / 0.69 (bell-shaped around the cut, not a one-sided cubic) |
| net zoom (%) | +75 / -81 / +310 (25 of 39 zoom-dominated, 14 pan/tilt-dominated) |
| net pan (%W) | 50 / 13 / 103 |
| net roll (deg, abs) | 4.1 / 0.03 / 9.6; 15 of 39 events roll > 3 deg (japan 44.2-44.9: -23 deg while panning -105 %W) |
| shutter fraction (blur length / px per frame) | median 0.02, p10 0 / p90 0.14, n = 15 (shutter angle < 50 deg, typically 0) |
Typical ones: japan 25.1-25.5 zoom x3.5 (12.7 %W/f) into a phone screen, with a white exposure wash; lottery 1.13-1.67 a zoom dive x4.6 (10.3 %W/f) then return 2.37-2.87; memory 0.70-1.20 zoom x11 (18.5 %W/f);
japan 0.93-1.50 and 2.07-2.33 vertical tilt whips (17-21 %W/f, +-100 %W net) cut mid-move. They land as a "decay" shot (class above): the first frame of the next shot is at 0.8-1.0 of the peak.
Blur: the frame pictured is crisp; softness at whip ends is exposure wash/defocus, not directional smear (contradicts the engine's "long shutter, 6 subframes").

## 5. Handheld / breathing (second pass: measured, not bounded)
* **Locked-off holds do not exist in the references.** Searched all six videos (japan, lottery, memory, railroads, tickets, jar) for windows where the dominant layer stays within 10 px / 1 % zoom / 0.5 deg for >= 1.5 s: **0 found**. Even at 1.0 s with 12 px: 11 windows, 12.4 s in total (lottery 4, memory 3, tickets 3, jar 1). A 0.3-1 Hz amplitude (periods 1-3 s) cannot be measured on 1 s holds. (Attempt 1, failed.)
* Attempt 2: slow pushes (2 s windows, v_img 0.12-1.5 %W/f, 55 windows) with a degree-2 polynomial removed. Residual RMS: **smoothest 10 % of windows 0.38 px (x), 0.78 px (y), 0.033 deg roll, 0.14 % zoom; p25 1.1 / 1.9 px, 0.05 deg; median 4.5 / 3.9 px, 0.11 deg** (the median windows are curved authored moves, not noise). Detection power: the same fit leaves 2.2 px / 3.3 px / 0.084 deg after injecting the engine's 0.3-1 Hz sway; 31-40 % of the reference windows are below that level. So: **sway at 0.3-1 Hz in the references is <= 0.4 px (x), 0.8 px (y), 0.03 deg roll (an upper bound from the cleanest windows; no hold to read it directly).** Control c12_av: residual 4.4/7.6 px in its one window; TitanicR10_full 0.48/0.99 px (smooth).
* Above 1 Hz (quietest windows, 6 videos): 1-3 Hz 0.63 px (0.2-1.9) incl. move leakage; **3-8 Hz 0.04 px** (estimator floor); roll 0.023 / 0.004 deg.

| band | reference | engine `HANDHELD` at amount 1 | mt10 (amount .55) |
|---|---|---|---|
| 0.3-1 Hz x/y | <= 0.4 / 0.8 px | 3.9 / 6.1 px | not separable |
| 1-3 Hz x/y | 0.63 px (quiet windows) | 0.8 / 1.1 px | 0.74-0.85 px (3.75 in the 5.0 s move) |
| 3-8 Hz x/y | 0.04 px | 0.18 / 0.3 px | 0.16-0.74 px |
| roll 1-3 Hz | 0.023 deg | 0.06 deg | 0.02 deg |

## 6. Rack focus / defocus: edge-profile widths (10-90 % rise of strong edges at 1080 wide)
Estimator: sample the profile of up to 500 strong edges (NMS along the gradient, +-11 px, plateau check, contrast >= 35-50 grey levels); width = distance between the 10 % and 90 % levels; statistic = 30th percentile of widths inside a cell (the sharp edges). Gaussian defocus sigma = width / 2.56 (extra sigma = sqrt(w^2 - w_focus^2) / 2.56). The in-focus level of these renders is 1.5-3 px (rendered outlines through h264).
* Attempt 1 (automatic): 5x3 cell sharpness proxy finds candidate windows (99), 12 confirmed by full-res widths (sharpening cell narrows >= 1.5x from >= 2.2 px). Visual check of one (railroads 2.27-3.27, `sheets/rack_rail.jpg`) showed a camera swing revealing new content, not a rack: the candidates are contaminated by camera moves. Keeping only windows with median v_img < 0.95 %W/f (6 racks): lottery 3.73 (width 8.9 -> 4.9 px, 24 frames), railroads 57.67 (4.4 -> 1.9, 14 f), railroads 24.93 (7.7 -> 3.0, 2 f), memory 42.6 (2.5 -> 1.6, 8 f), lottery 52.83 (2.5 -> 1.6, 6 f), tickets 42.83 (5.9 -> 2.4, 18 f).
* Attempt 2 (manual ROIs on racks seen in the contact sheets): japan 0.00-0.40 s: far character (head) width **14.5 / 13.2 / 13.9 / 6.5 / 2.0 px at frames 0, 3, 6, 9, 12** (sigma 5.4 px -> 0 in about 6 frames = 0.2 s) while the button (near) goes 3.3 -> 2.0; memory 0.8-1.6 s: far region 8-14 px (sigma 3.3-5.4), the card 8.7-10 px then 1.0-1.4 px.
* **Result (8 usable racks: 6 clean automatic + 2 manual; the brief asks >= 10 so 2 are missing)**: width at the soft end 2.4-14.5 px (median 6), i.e. extra sigma 0.7-5.4 px at 1080 (mean 2.0, p90 3.0 auto; 5.4 max manual; disc radius ~ 2 sigma = up to 11 px); far (background) cell sigma mean 1.2, max 3.7; **duration of the width change 4-24 frames (median 9, p10 4, p90 22; japan 6)** = 0.13-0.8 s. Engine: `DOF.shallow` 60 px*m gives 22 px radius for a background 8 m behind a subject at 2 m (11 px at `medium`) and film_motion rack follows `smooth(0.9 s)`: the reference racks are 2x shorter and the strongest blur is about half of `shallow`.

## 7. Dolly vs zoom (parallax test)
Per-feature radial expansion rate k_i about the focus of expansion of the dominant similarity (3-frame windows, features tracked by LK); statistic = (p90 - p10)/|median| of k_i over the features (character motion included). Calibration on reference frames with known synthetic transforms: **uniform lens zoom (5 %): 0.12 (p90 of trials 0.2); forward dolly over a ground plane with a far wall (depth 1..4): 2.4** (correlation of k with image y 0.71 vs -0.02). Classes: <0.5 zoom-like, 0.5-1.0 mixed, >= 1.0 dolly-like (parallax). Character motion inflates the spread, so "dolly-like" is an upper bound.
| group (6 refs) | n | zoom-like | mixed | dolly-like | median spread |
|---|---|---|---|---|---|
| slow pushes/pulls (0.15-2 %/frame), per shot | 113 | 26 (23 %) | 37 (33 %) | 50 (44 %) | 0.91 |
| fast segments (>= 2 %/frame), per shot | 15 | 8 | 6 | 1 | 0.39 |
| fast zoom-dominated events (whips), per event | 45 | 21 (47 %) | 12 (27 %) | 12 (27 %) | 0.59 |
Per video median spread (slow): japan 0.64, lottery 0.90, memory 0.97, railroads 1.43, tickets 0.70, jar 0.73. Second, independent view: border-ring vs dominant-plane scale: slope 0.84-0.92, per-shot ratio 0.97-1.03 (weak depth difference on the whole frame). **Rig decision: pushes are camera moves with parallax (44 % clearly, 33 % partly) and constant lens; fast zoom whips are mostly lens-like (47 % uniform) so a lens/FOV punch is right for about half of them.** No per-move FOV curve (focal length) could be extracted: vanishing-point FOV needs two orthogonal line families that exist in few frames (not attempted per move; the teardown's median is 76 deg vertical, p25 52, p75 89).

## 8. Foreground / background layers (parallax between layers)
Two-layer split of the per-feature expansion rates (2-means; 132 segments, up to 5 windows each). The test had to be null-calibrated: a unimodal Gaussian split gives "separation" 2.71 (p99 3.13; heavy-tailed t4 p99 2.70), so only separation > 3.13 counts (41 % of all 276 windows exceed it). **32 of 132 shots (24 %) show a real two-layer split in >= 2 windows**: 11 with the central layer expanding faster (character/prop in front of the set: japan 19.4 s, memory 16.5/18.9/24.3 s, railroads 3.8/10.7 s, tickets 0.0/7.2/8.9 s, jar 24.3/40.7 s; near/far rate ratio median 2.8), 17 with the peripheral layer faster (floor/foreground props), 4 ambiguous. Near/far expansion ratio over the 32: median 1.86 (p10 0.42, p90 9.6; far layer sometimes ~0 so the ratio is unstable). **That is 11 character-in-front shots, short of the 20 requested; colour segmentation of the character was not done** (second attempt would have been a mask; the dominant-vs-ring comparison above is the second, weaker, independent method, ratio ~1).

## 9. Boundaries, whips hidden in dissolves (uses `edit_reports/*.json`, 121 transitions of japan/lottery/memory)
Camera speed signature (v_img, %W/frame) per class: median speed 10-3 frames before / peak inside / median 3-10 frames after:
| class | n | length (f) | before | inside median (p10-p90) | after |
|---|---|---|---|---|---|
| dissolve | 49 | 8 | 0.29 | 0.58 (0.12-3.64) | 0.40 |
| cut (hard) | 3 | 1 | 5.75 | 12.7 (6.7-16.3) | 2.04 |
| whip | 12 | 8 | 0.61 | 7.0 (5.2-10.2) | 0.80 |
| whiplink (camera link) | 10 | 10 | 0.48 | 7.2 (4.0-18.8) | 0.59 |
| zoomwhip | 9 | 4 | 1.10 | 2.8 (0.8-6.5) | 1.19 |
| motion (fast move, no edit) | 38 | 1 | 1.33 | 2.0 (0.2-4.7) | 1.47 |
Whips/links start from a near-still camera (0.5-0.6) and accelerate inside the edit; hard cuts happen in an already fast move (5.75 before, 12.7 inside). **11 of 49 dissolves (22 %) hide a whip (inside peak > 2.5 %W/f; 7 above 3.5)**: japan 7.8, 36.4, 49.4 s; lottery 12.2, 14.2, 22.9, 23.6 s; memory 1.57 (15.5 %W/f), 18.5, 24.1, 42.2 s. So the edit list's "dissolve" class includes fast moves; dissolve length 8 f median = 0.27 s.

## 10. Directional motion blur on fast frames (26 full-resolution frames)
Method: the 26 fastest events (flow 29-228 px per frame at 1080, median 74) across the six videos; on the peak frame the edge widths (section 6 estimator) of edges whose gradient is aligned with the local flow direction (|cos| > 0.85, wa) vs perpendicular edges (|cos| < 0.4, wp), only where the flow > 20 px/frame; blur length L = sqrt(wa^2 - wp^2). Result: **wa 2.24 px vs wp 2.14 px (median); L median 0.4 px, mean 0.7, p90 2.0, max 3.3; 25 of 26 frames < 3 px; shutter fraction L/flow median 0.003, max 0.03 (< 11 deg of shutter)**. (Independent first estimate with a synthetic-reblur fit on 15 frames: median 0.02, p90 0.14.) **No directional motion blur: the shutter we must use is 0 - one sample per frame, `blurSubframes` = 1 for whips.** The whips read as fast through displacement: 4-16 %W per frame (median 6.7) with edge-to-edge speed of up to 228 px/frame, two to three frames of mid-move, plus the exposure wash (section 11) and the cut/dissolve at the speed peak.

## 11. Accents: vignette, brightness, zoom pulses (calm windows, control baseline)
Residual of each per-frame quantity against its 17-frame running median, only on calm frames (v_img < 1.2 %W/f, 5077 reference frames vs 980 frames of our two renders):
| quantity | reference |resid| p99 / p99.9 | control p99 / p99.9 | frames above threshold, refs vs controls |
|---|---|---|---|
| vignette (corner/centre luminance) | 0.051 / 0.100 | 0.056 / 0.081 | 0.65 % vs 0.92 % (> 0.06): **no accent** |
| mean luminance (relative) | 0.027 / 0.058 | 0.015 / 0.022 | 0.49 % vs 0.00 % (> 4 %): memory 1.7 %, tickets 0.4 %, others 0: occasional exposure flashes (the white wash of link transitions) |
| zoom (ln-scale, % above 1 s trend) | 1.39 / 2.72 | 0.50 / 1.67 | 3.8 % vs 1.0 % (> 0.5 %): japan 9.1 %, railroads 7.1 %, jar 5.6 %, lottery 2.6 %, tickets 1.7 %, memory 1.0 % |
Conclusion: **no frame-level vignette pulse exists** (the references' tails equal our controls'); **small zoom pulses exist** (up to 2 % scale within about 8 frames in calm frames, 3.8x the control rate in japan/railroads/jar) and a **brightness flash** appears around link transitions. Not synchronised to audio beats (not tested).

## 12. MotionTest10 (`out/titanic2/mt10.mp4`, 10.0 s, 60 fps; analysed at 30 fps) per segment
**The draft is defective: 86 frames (6.57-7.98 s, 1.43 s) are pure white (mean level 255, std < 3)** - this is where the whip at 7.5 s should be. Nothing of the whip can be measured; the clip jumps from the captain scene at 6.5 s to the captain close-up at 8.0 s (`ev/mt10_whip.jpg`, `sheets/mt10_all.jpg`). Check `finalFx.whip` / the whip frames of the 240-479 chunk before judging the whip. Everything else was measured: `cam_compare.py` 24/29 clip rules PASS, 34/44 per-move rules PASS.
| segment (s) | class | peak v (%W/f) | tpk / v0 / v1 | net roll | other |
|---|---|---|---|---|---|
| 0.00-1.13 (cut at 1.2) | ramp | 3.39 | .91 / .10 / .54 | -6.2 deg | pan 48 %W |
| 1.43-4.80 | bell | 3.75 | .55 / .22 / .11 | +13.2 deg | zoom +107 %, 1-3 Hz 0.74 px, 3-8 Hz 0.25 px |
| 5.00-6.47 | other | 0.97 | .49 / .33 / .56 | +9.6 deg | pan 3 %W |
| 8.10-9.97 | drift | 1.26 | .69 / .52 / .61 | -15.8 deg | pan 50 %W, 1-3 Hz 0.85 px |
Per-move FAILs (limits p5-p95 of the pooled reference moves of the same kind +-10 %): 0.00 s shape (nearest reference (tpk,v0,v1) distance 0.17 > 0.15); 0.87 s shape 0.23 > 0.19 and overshoot 12 % > 9.6 %; 1.43 s overshoot 47 % > 8.4 %; 2.87 s peak/mean 4.04 > 2.97 and shape 0.36 > 0.19; 5.00 s roll rate 0.25 > 0.214 deg/frame, 1-3 Hz handheld 3.75 > 2.2 px, 3-8 Hz 0.74 > 0.21 px; 8.10 s roll rate 0.29 > 0.214. Clip FAILs: shot_pom 1.85 (band 1.9-5.8: moves too even), |net roll| per shot 11.4 deg (band 0.27-8.1), share of still frames 1.3 % (reference median 40 %, p5 2 %: the camera never rests), fast-event durations 0.03 s half-peak / 0.17 s total (band 0.23-0.93 / 0.37-1.17; the 5-frame event at 3.23 s is a hard seam, the real whip is white).
The image roll of 6-16 deg per shot comes from pan + orbit with a 27-42 deg lens (pure `roll: 0` in the rig); in the references the median is 1.4 deg (p90 12) at a 76 deg lens.

## 13. Exact constants to change
`src/films/titanic2/film_motion.ts`
| line / constant | now | change to | evidence |
|---|---|---|---|
| `handheld(camBase, { amount: 0.55, seed: 5 })` | 0.55 | **0** (0.1 at most) | quiet-window 1-3 Hz 0.75-0.85 px (ref 0.63, p95 of shots 2.2), 3-8 Hz 0.16-0.74 px (ref 0.04), roll rate 0.25-0.29 deg/frame (limit 0.214) |
| `A_KEYS` / `B_KEYS` fov (42,39,36,33,33,34 / 31,29,27) | 27-42 deg | **~76 (52-89)**, constant per shot; get the close-up by dolly (dz) not lens | refs median 76 deg; tele lens + orbit gives 6-16 deg image roll |
| `whipOffset` `dOut = 0.22`, `dIn = 0.34` | 0.56 s total | keep 0.56-0.67 s; **make the out ramp and the in decay follow the `ramp` and `decay` speed tables** (`inCubic`/`outCubic` peak exactly at the seam) | whip total 0.67 s (0.33-1.17), half-peak 0.47 s |
| `tgt.addScaledVector(right, w * 1.35 * widthAtAim)` | 1.35 widths per side (peak ~61 %W/frame) | **0.28** per side (net 56 %W; p90 111) | peak 6.7 %W/f (p90 15.8) |
| `c.finalFx.whip = min(0.1, ...)` | whip blur on | **0** (and check whether it causes the white frames) | shutter fraction 0.003 (max 0.03) |
| whip roll | none (`roll: 0`) | add 2.7 deg median (p90 19) to ~47 % of whips | 47 % of events > 3 deg net roll |
| rack focus `smooth((t - 4.4) / 0.9)` | 0.9 s | **0.3 s** (0.13-0.73) | 4-22 frames, median 9 |
| `lag((u) => aimOf(u + 0.56), t, 0.28)` | tau 0.28 s | **0.22 s** (0.15-0.35) | decay shots reach 0.37 of peak 0.47 s after the peak = 2.1 tau |
| camera never at rest (still share 1.3 %) | continuous keys | add 0.5-1.0 s near-still holds (v < 0.25 %W/f) so ~40 % of frames are still | ref median 40 % (14-61) |
| `aperture: 0.55, focus: 3` | - | check that the far set blur is <= sigma 5 px (radius ~ 10 px); strongest reference blur sigma 5.4 | section 6 |
`src/engine/kit/camera.ts`
| item | now | change to |
|---|---|---|
| `HANDHELD.bands` | 0.3-1 Hz: yaw .17 pitch .24 roll .15 dolly .017; 1-3: .035/.045/.06/.0045; 3-8: .008/.012/.03/.001 | all 0.3-1 and 3-8 Hz entries 0; 1-3 Hz yaw .02 pitch .02 roll .02 dolly 0 |
| `finish()` `o.hand ?? 1`; `RECIPES[*].hand` (1, 1.2, 1.5, 0.8) | 0.8-1.5 | 0 (REF_CAMERA.handheld.amount) |
| `EASE` + `RECIPES[*].ease` weights | drift 0.78, whipIn 0.13, lateS 0.05, whipOut 0.03, linear 0.01 | decay 0.38, ramp 0.29, bell 0.15, drift 0.10, other 0.08 via `profileFromSpeedTable(REF_CAMERA.speedCurve[k])`; `EASE.drift` end speed .41 -> .69 |
| `WhipOpts.dur` default 0.32 (per side) | 0.32 | 0.33 per side; `amount` 0.22 -> 0.28; `zoom` 1.6 -> drawn from net zoom [-78 %, -4 %, +400 %]; profile `g = u*u*u` -> `ramp` (out) / `decay` (in) tables; `roll` 0.04 rad (pan only) -> 2.7 deg median for ~47 % of whips |
| `blurSubframes` max 6 (long shutter) | 1-6 | 1 |
| `DOF.shallow` 60 / `macro` 130 px*m | radius up to 22 px at 8 m | cap the sigma at 5.4 px (radius ~ 11 px): shallow 30, macro 60 |
`src/engine/kit/motion.ts`: add `profileFromSpeedTable` and the speed tables (section 15); `lag` is right in kind (decay arrival) - callers use tau 0.22; `smooth`/`inOutCubic`/`runProfile` ramps stay for characters, not for the camera (bell is 15 % of moves).

## 14. Camera recipe for a 60 s Short (pooled six references, 389 s; per minute)
| item | value (p10 - median - p90) |
|---|---|
| edits / moving shots | ~19 moving shots per minute (125 in 389 s), 25 cuts+dissolves per minute |
| moving shots by class (19 per minute) | decay 7 (38 %), ramp 5.5 (29 %), bell 3 (15 %), drift 2 (10 %), other 1.5 (8 %) |
| peak image speed per class (%W/frame) | decay 0.9 - 3.5 - 7.6; ramp 1.6 - 3.5 - 9.5; bell 0.8 - 2.7 - 13.8; drift 0.35 - 0.48 - 3.1 |
| shot length per class (s) | decay 0.63 - 1.57 - 3.5; ramp 0.77 - 1.55 - 5.5; bell 1.6 - 2.8 - 6.3; drift 0.54 - 1.03 - 1.56 |
| all moving shots | length 0.71 - 1.83 - 4.8 s; peak 0.7 - 3.1 - 8.4 %W/f; peak/mean 1.6 - 3.1 - 7.1; net zoom -47 - +11 - +116 %; net pan 2.6 - 18 - 91 %W |
| fast moves (whips, links, zoom whips) | 12.8 per minute (7.6-23 by video), peak 4.0 - 6.7 - 15.8 %W/f, half-peak 0.2 - 0.47 - 0.97 s, total 0.33 - 0.67 - 1.17 s, 54 % zoom (net -78 / -4 / +400 %), 46 % pan/tilt (net 12 - 56 - 111 %W); 22 % of dissolves hide one |
| roll | per moving shot 0.12 - 1.4 - 12 deg (net, smooth); whips 0.1 - 2.7 - 19 deg, 47 % over 3 deg |
| lens (vertical FOV) | 52 - 76 - 89 deg (teardown); constant within a shot; push = dolly (77 % show parallax), fast zoom whip = lens 47 % / dolly 53 % |
| handheld / shutter | none / none (0 subframes) |
| rest | 40 % of frames below 0.25 %W/f (14-61 % by video) |
| rack focus | 4 - 9 - 22 frames, extra blur sigma 0.8 - 2 - 3 px (max 5.4) |
| zoom pulses | up to 2 % within ~8 frames in calm frames (3.8x control in japan/railroads/jar); no vignette pulse |
| dissolves | 8 frames (0.27 s), 22 % with a whip inside; hard cut only in an already fast move |

## 15. Ready-to-paste TypeScript (also in `scripts/motion/camera_ref_constants.ts`; type-checked with `tsc --strict`)
```ts
// ---- measured camera constants (docs/motion/CAMERA_CURVES.md; six references, 389 s; speeds in % of the frame WIDTH per 30 fps frame)
export type MoveClass = 'decay' | 'ramp' | 'bell' | 'drift' | 'other';
export const REF_CAMERA = {
  /** the references have no handheld: <= 0.4 px at 0.3-1 Hz, 0.04 px above 3 Hz, roll 0.02 deg. Leave `amount` at 0 (0.1 = a trace). */
  handheld: { amount: 0 },
  /** directional blur length / px per frame: median 0.003, max 0.03 -> no shutter blur at all */
  shutterFraction: 0, blurSubframes: 1,
  /** share of moving shots by velocity-profile class (125 shots, 6 references) */
  classMix: { decay: 0.38, ramp: 0.29, bell: 0.15, drift: 0.10, other: 0.08 } as Record<MoveClass, number>,
  /** v / v_peak at u = 0, .1, ... 1 of the shot (median of the class). decay = starts at peak, ease-out (reaches 0.37 at u = 0.30); ramp = still, then accelerates into the cut */
  speedCurve: {
    decay: [1.0, 0.79, 0.62, 0.37, 0.25, 0.17, 0.12, 0.12, 0.08, 0.07, 0.06],
    ramp:  [0.05, 0.08, 0.09, 0.09, 0.08, 0.10, 0.12, 0.10, 0.33, 0.78, 0.97],
    bell:  [0.12, 0.16, 0.35, 0.42, 0.46, 0.40, 0.18, 0.23, 0.13, 0.07, 0.05],
    drift: [0.76, 0.79, 0.81, 0.81, 0.83, 0.91, 0.94, 0.91, 0.93, 0.78, 0.69],
    other: [0.57, 0.59, 0.65, 0.36, 0.36, 0.23, 0.25, 0.19, 0.11, 0.16, 0.53],
  } as Record<MoveClass, number[]>,
  /** per class: peak image speed %W/frame and shot length s, [p10, median, p90] */
  peakSpeed: { decay: [0.9, 3.5, 7.6], ramp: [1.6, 3.5, 9.5], bell: [0.8, 2.7, 13.8], drift: [0.35, 0.48, 3.1], other: [0.9, 2.6, 5.9] } as Record<MoveClass, number[]>,
  shotLen:   { decay: [0.63, 1.57, 3.5], ramp: [0.77, 1.55, 5.5], bell: [1.6, 2.8, 6.3], drift: [0.54, 1.03, 1.56], other: [1.8, 2.4, 6.9] } as Record<MoveClass, number[]>,
  /** a fast move (whip / zoom whip / link): 12.8 per minute (7.6-23 by video) */
  whip: {
    perMinute: 12.8, peakSpeed: [4.0, 6.7, 15.8],          // %W/frame [p10, median, p90]
    durHalfPeak: [0.2, 0.47, 0.97], durTotal: [0.33, 0.67, 1.17], // seconds; bell-shaped, peak at 0.44 of the event (0.2-0.75)
    zoomShare: 0.54,                                         // 54 % zoom-dominated, 46 % pan/tilt
    netZoomPct: [-78, -4, 400],                              // % (scale change over the event)
    netPanW: [12, 56, 111],                                  // % of frame width
    rollDeg: [0.1, 2.7, 19], rollOver3degShare: 0.47,        // |net roll| of the event
    afterSpeedOverPeak: [0.8, 1.0],                          // the next shot starts at 0.8-1.0 of the peak and decays as `decay`
  },
  roll: { perShotAbsDeg: [0.12, 1.4, 12] },                  // |net roll| per moving shot [p10, median, p90]; smooth, no noise
  stillShare: 0.40,                                          // share of frames with image speed < 0.25 %W/frame (0.14-0.61 by video)
  lag: { tauSec: 0.22 },                                     // critically damped follower: decay shots fall to 0.37 of peak 0.47 s after the peak -> tau = 0.47 / 2.1
  rack: { frames: [4, 9, 22], softSigmaPx: [0.8, 2.0, 3.0], maxSigmaPx: 5.4 },   // focus change duration; extra Gaussian sigma at 1080 wide
  lensVfovDeg: { p25: 52, median: 76, p75: 89 },
  push: { dollyShare: 0.77, lensShare: 0.23 },               // slow pushes: parallax (dolly-like or mixed) 77 %; fast zoom whips: 47 % lens-like
  pulses: { zoomPctMax: 2, widthFrames: 8 },
} as const;

/** position profile 0..1 from a speed table (linear speed between the 11 samples, integrated and normalised): use as the ease of a move */
export function profileFromSpeedTable(tab: readonly number[]): (u: number) => number {
  const n = tab.length - 1, N = 400, cum = new Float64Array(N + 1);
  const sp = (x: number) => { const p = Math.min(Math.max(x, 0), 1) * n, i = Math.min(n - 1, Math.floor(p)); return tab[i] + (tab[i + 1] - tab[i]) * (p - i); };
  for (let k = 1; k <= N; k++) cum[k] = cum[k - 1] + 0.5 * (sp((k - 1) / N) + sp(k / N)) / N;
  const tot = cum[N];
  return (u: number) => { const x = Math.min(Math.max(u, 0), 1) * N, i = Math.min(N - 1, Math.floor(x)); return (cum[i] + (cum[i + 1] - cum[i]) * (x - i)) / tot; };
}
/** draw a class by the measured mix; u uniform [0,1) */
export function pickMoveClass(u: number): MoveClass {
  let a = u; for (const k of Object.keys(REF_CAMERA.classMix) as MoveClass[]) { a -= REF_CAMERA.classMix[k]; if (a <= 0) return k; } return 'other';
}
```

## 16. Validation, tolerances, controls
* `cam_compare.py` uses all six references. Shot-level metrics and class shares: p5-p95 of medians of n <= 10 shots bootstrapped from the 125 pooled reference shots; window metrics: p5-p95 of all 10-20 s reference windows +-15 % of the median; events: bootstrap of 83 reference events; **per-move rules** (works for a single long shot): every speed bump is compared with the pooled reference moves of the same kind (interior / start-cut / end-cut), rules duration, peak speed, peak/mean, shape (nearest-neighbour distance in (tpk, v0, v1) <= the p90 of the pool's own leave-one-out distances), roll rate, 1-3 Hz and 3-8 Hz handheld, overshoot.
* Leave-one-video-out (six runs): clip-level rules failing 0 / 1 / 1 / 12 / 4 / 4 of 29 for japan / lottery / memory / railroads / tickets / jar = 22 of 174 (12.6 %; 6.9 % without railroads, the busiest camera at 23 fast moves per minute); per-move rules 19/192, 14/137, 18/178, 30/174, 7/162, 12/188 = **100 of 1031 (9.7 %)**, in line with 90 % bands.
* Leave-one-shot-out of the class speed curves (first pass, 3 refs): 84 % of the 11 points inside the p10-p90 of the other shots of the class.
* Controls (this run): c12_av.mp4 (10 s): 25/29 clip rules PASS (FAIL: end speed 0.81, peak speed 1.25, peak/mean 1.5, drift share 0.5), 43/50 move rules. TitanicR10_full.mp4: 23/29 (FAIL: peak speed 1.3, peak/mean 2.1, handheld 1-3 Hz 0.2 px (smoother than the refs), fast share 0.4 %, fast-move duration 0.23 / 0.33 s), 168/206 move rules. mt10: 24/29 and 34/44 (section 12).
* Software: `cam_metrics.py` (clip JSON incl. `moves`), `cam_compare.py`, `build_refs.py` (rebuilds `ref_shots.json` from `ref_signals/*.npz`), per-frame reference signals of all six videos.

## 17. Not determined
See `/home/user/ws/r13/handoff/camera-curves.md`.

## 18. First-pass engine vs measured table (three references; superseded where section 13 says otherwise)
| item | engine | measured | action |
|---|---|---|---|
| HANDHELD bands (yaw/pitch/roll/dolly) | 0.17/0.24/0.15 deg, 1.7 % at 0.3-1 Hz; .035/.045/.06 deg, .45 % at 1-3; .008/.012/.03 deg, .1 % at 3-8 | none detectable above 1 Hz (0.6 px / 0.023 deg at 1-3, 0.04 px / 0.004 deg above 3); 0.3-1 Hz unresolved, <= 0.8 px | amount ~0; if any, 1-3 Hz only: 0.5 px (0.02 deg yaw), roll 0.02 deg, no dolly sway, drop the 3-8 Hz band |
| control c12_av | 1-3 Hz 2.15 px, roll 0.075 deg, roll speed p90 0.61 deg/frame | 0.55-0.79 px, 0.016-0.035 deg, 0.20 deg/frame | roll noise 3x too large (fails) |
| `whip()` duration | 0.32 s (u^3 ramp, peak at the cut) | 0.52 s above half peak, 0.64 s total, p10-p90 0.22-0.95; bell-shaped around the cut (peak at 0.45 of the event) | use 0.5 s event: 0.25 s ramp-up (accelerating) + 0.25 s decay |
| whip zoom amount | factor 1.6 (peak 15.8 %/frame = 9.3 %W/f image) | net zoom median x1.75 (p10 x0.19, p90 x4.1), 64 % of whips are zoom, 36 % pan | draw net zoom from 0.5-4x, pan 13-103 %W |
| whip pan amount | 0.22 W per side, peak 6.9 %W/f | net 50 %W (13-103), peak 7.7 %W/f (3.6-13.3) | amount 0.5 W |
| whip roll | 0.04 rad (2.3 deg) only for pan | 4.1 deg net, 38 % of events > 3 deg, up to 23 deg | add 2-9 deg roll to ~40 % of whips |
| whip motion blur | `blurSubframes` up to 6 (long shutter) | shutter fraction 0.02 (p90 0.14) | no directional blur; 1-2 subframes |
| EASE.drift (.7,.7,.6,.8) | v0 .81, v1 .41, peak/mean 1.24 | drift class v0 .77, v1 .71, peak/mean ~1.2; only 8 % of shots | ok shape; end speed should be .7 |
| EASE.whipIn (.5,1,.3,.9) | tpk .22, v0 .93, v1 .07, peak/mean 2.2 | decay: tpk 0, v0 1.0, v1 .06 (floor), peak/mean ~3 | close; make it steeper at the start (speed .62 at 20 %, .25 at 40 %, .09 at 60 %) |
| EASE.whipOut (.7,.1,.8,0) | tpk 1.0, v0 .03, v1 .99, peak/mean 5.0 | ramp: still for 70 %, .38 at 80 %, .88 at 90 % | close |
| EASE.cubic / sine / lateS | symmetric, tpk .5, v0 = v1 = 0 | bell class only 16 %; real bells are asymmetric and broad | use sparingly |
| class mix | recipes: 22 % drift, 36 % whipIn, 32 % whipOut, 10 % lateS | decay 40, ramp 29, bell 16, drift 8, other 8 | re-weight |
| move speed | control peak v_img 1.25 %W/f (shot median), peak/mean 1.5-2.1 | 3.1 (0.8-6.6), peak/mean 3.1 (1.8-6.5) | camera moves ~2.5x too slow and too even |
| fast events/min | control 3-6 | 7.7-14.9 | more fast moves |
| cut rate | 25-27/min (teardown) ok; control c12_av 42/min | 24-29/min | c12 too cut-heavy |

