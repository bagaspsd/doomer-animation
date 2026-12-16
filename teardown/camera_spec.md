# Camera teardown (round 8, agent "camera")

Source: the five references (jar 64.8 s, japan 60.5 s, cashier 57.7 s, tickets 63.3 s, memory 77.8 s; 1080x1920, 30 fps; 306 s, 151 shots).
Machine-readable version: `camera_spec.json`. Every number below was measured with the scripts in `teardown/camera_tools/` (data in `teardown/camera_tools/data/`)
and, where "by eye" is written, labelled from per-shot keyframe sheets. The reverse-video `measure.py` shot list misses most cuts of these films (it reports jar as 18 shots,
13 s long shots; there are about 37, see below), so it was not used for cuts.

How it was measured
- Global motion per frame (30 fps, 270x480): Lucas-Kanade features + RANSAC similarity transform -> scale, translation, roll per frame (`motion.py`). It reports the
  dominant plane's motion; parallax of near/far layers is not separated.
- Shot boundaries: colour-histogram change between windows before/after each frame, then confirmed by feature continuity across the boundary (ORB matches between f-7 and
  f+7 compared with the controls f-14..f-7 and f+7..f+14) (`shots.py`, `confirm.py`, `analyze.bounds`). Spot-checked on one contact sheet (24 candidate boundaries of jar, before/after frames): the rule kept the real cuts and whips and rejected continuous
  camera moves (it initially rejected one real cut whose far side had too few features; a second rule for that was added). The other four videos were only checked through the keyframe sheets of their shots
  (`key_*.jpg`: consecutive keyframes were different shots). It can miss soft cuts between similar-looking shots, so shot counts and cut rates are lower bounds. Cut types: dissolves found by fitting each frame near a boundary as an alpha blend of the frames 10 before/after (`dis2.py`).
- FOV: LSD line segments -> RANSAC vanishing points -> f^2 = -(v1.v2) (`vp.py`). Validated on synthetic grids rendered at 30/45/60/75/90 deg: estimates within 1-8% when
  two orthogonal families are present (`vp_test.py`). Only rooms/streets/floors give an answer: 895 estimates (2 per second per video, weight = inlier line length).
- Shot size, angle class: by eye (151 shots), sizes defined by head height (see below). Automatic head detection found a head in only 12-35% of frames, so it is only a sanity check
  (detected heads: median 0.13 of the frame width = 0.23 of its height).
- Depth of field: width of strong edges (px at 1080 wide) from the gradient/contrast ratio along the edge normal (`blur.py`), 4 samples a second.

## 1. Shot lengths and cut rate

| | jar | japan | cashier | tickets | memory | pooled |
|---|---|---|---|---|---|---|
| shots | 37 | 30 | 22 | 28 | 34 | 151 |
| cuts/min | 33.3 | 28.8 | 21.8 | 25.6 | 25.4 | 27.0 |
| mean s | 1.75 | 2.02 | 2.62 | 2.26 | 2.29 | 2.15 |
| median s | 1.33 | 1.63 | 1.92 | 1.58 | 1.67 | 1.60 |
| p10 / p90 s | .56/3.47 | .80/3.89 | .72/4.53 | .56/4.35 | .68/4.57 | .67/4.27 |

Histogram (pooled): <0.5 s 7, 0.5-1 32, 1-1.5 34, 1.5-2 17, 2-3 24, 3-4 17, 4-6 14, >6 6. Lag-1 autocorrelation of lengths 0.13 (no long-short pattern; lognormal, median 1.6, sigma about 0.66;
`sampleShotLength()`). Slightly slower in the second half (mean shot length by quarter of the video, averaged over videos: 1.8, 1.9, 3.5, 2.6; cashier has one 11 s shot that inflates Q3).

## 2. Cut types (146 boundaries)

| type | share | what it is |
|---|---|---|
| dissolve | 39% | cross-dissolve, median 5 frames (0.17 s; p10 2, p90 8 frames) |
| whip / fast move | 31% | the camera is already moving fast across the cut: zoom whip 24, pan 11, tilt 10 |
| hard cut | 30% | no motion across the cut |

Whips (measured on 45): **zoom** whip lasts 0.36-0.64 s including its tail, peak 8-18% scale change per frame (2.2-3.4x in a quarter second); **pan** 0.57-0.73 s, peak 0.05-0.07
frame widths per frame, net 0.3-0.7 frame width; **tilt** 0.47-0.79 s, peak 0.05-0.11 frame heights per frame. The cut sits at the speed peak; the picture on both sides is smeared.
Recipe: `whip(rig, {out:true, in:true, kind, dur:0.32})`.

## 3. Camera moves (137 shots long enough to fit)

Every shot moves. Share: push 52%, pull 26%, pan 7%, tilt 7%, locked (handheld only) 9%.
- **push** (dolly toward the subject, scale of the dominant plane): total +39% median (p25 +17, p75 +87, p90 +164) over a median 1.6 s (p90 4.2 s). Rate median 23%/s: shots <1.5 s 24%/s, 1.5-2.5 s
  31%/s, >2.5 s 14%/s (so long shots are slow drifts, short ones are punches).
- **pull**: total -37% median (p25 -56, p75 -25) over 2.1 s median.
- **pan/tilt**: 0.13-0.28 frame widths per second (median 0.17), 1-4 s long; the reveal pan that slides past a foreground object is the typical use.
- **Orbit**: not separable from translation in a 2-D tracker; seen by eye in a few shots (cashier trash can, memory barber chair), roughly 15-35 deg arcs with a small push (not measured).
- **Crane**: by eye, descending high-wide establishing shots (jar balcony over the army, cashier moon boat) and rising top-down inserts.

Easing (median normalised zoom curve of 72 push/pull shots, clustered by the share of the move done in the first third):
| profile | share | cubic-bezier fit | meaning |
|---|---|---|---|
| drift | 22% | (0.7, 0.7, 0.6, 0.8) | near linear |
| whip-in | 36% | (0.5, 1.0, 0.3, 0.9) | arrives fast, 90% done at 45% of the shot, then crawls |
| whip-out | 32% | (0.7, 0.1, 0.8, 0.0) | crawls, then accelerates into the cut (last 25% holds the move) |
| late S | 10% | (0.7, 0.0, 0.3, 1.0) | |
Median over everything is almost linear (fit (0.2,0.1,0.8,1.0), residual 0.0018 vs 0.045 for linear): the classes cancel. The film's old `easeInOutCubic` has no counterpart in the
references (residual 0.25).

## 4. Handheld
Band amplitudes (RMS position, median of 67 shots whose tracking is reliable throughout; nothing is added by compression noise above 8 Hz):
| band | x (px at 1080) | y (px at 1920) | roll deg | zoom % |
|---|---|---|---|---|
| 0.3-1 Hz | 3.7 | 5.4 | 0.15 | 1.7 |
| 1-3 Hz | 0.9 | 1.2 | 0.06 | 0.45 |
| 3-8 Hz | 0.2 | 0.3 | 0.03 | 0.09 |
It is a slow floating sway, not a shake: nothing visible above 3 Hz. Residual after a 0.5 s detrend: median 0.26% of the frame width (p75 0.69%). Roll 0.1-0.2 deg.
`HANDHELD` in camera.ts is these numbers; `camera_check` reproduces them (3.74 px, 0.164 deg, 1.74% dolly).

## 5. Lens (vertical FOV)
Weighted median **76 deg** (p25 52, p75 89, p90 100) = 23 mm on a portrait 24x36 sensor. By video: japan 83, cashier 72, memory 72, tickets 56, jar 46 (jar is landscapes and
one-point halls where the estimator is weak). The brief's "35 mm eq. hero push" (53 deg) is a long lens compared with what the references use in rooms: close-ups are made by moving the
camera to the face (wide-angle distortion, strong background perspective), not by zooming. Classes used: ultra 100, wide 76, normal 55, tele 32, macro 26 (the last two are assumed for inserts;
not measurable by vanishing points).

## 6. Shot size and angle (151 shots, by eye)
Size by head diameter as a fraction of frame height: ECU >= 1.0 (3%), CU about 0.5 (11%), MS about 0.24 (26%), WS about 0.06 (25%), EWS about 0.016 (11%), plus INSERT (an object fills the frame, no
character, 26%). Angles: eye level 66%, high (mostly top-down inserts and balcony views) 19%, low (hero shots, macro on props) 15%. No sustained dutch angle in 151 shots.
Cut to cut (146 cuts): 41% go to or from an insert; of the rest 30% keep the size class, 40% change by one class, 20% by two or more; 27 wider vs 29 tighter (balanced). Inserts are 26% overall (jar 9/37, cashier 7/22, japan 8/30, tickets 9/28, memory 6/34); from the keyframes they are props or macro views, mostly with a soft background (not counted).

## 7. Depth of field
In-focus edges measure 4-6 px wide (anti-alias + video compression); at p90 the edge widths are 18-30 px, i.e. blur radii of about 10-22 px at 1080 wide. 22-37% of all edge samples (median per frame)
are soft (>8 px) and 11-20% very soft (>16 px). So DoF is on in every frame (not only in inserts): foregrounds and backgrounds are always soft, the subject sharp.
Rack focus (soft share changes by >0.2 within 1 s without a cut): 7 events in 323 s = 1.3 per minute, about 1 s each, mostly foreground blur -> subject (japan 2.5 s, cashier 4.0 s, memory 34.5 s and 47.8 s).
Core today: coc = |1/d - 1/focus| * aperture, radius capped at uMaxR = 10 px: it cannot reach the references' 15-22 px blur. Recommendation for `post`: raise uMaxR to 24 (and keep `aperture` semantics).
`DOF` classes in camera.ts are expressed as blurK (radius px = blurK * |1/d - 1/focus|, 1080 wide): medium 30, shallow 60, macro 130.

## 8. What the camera.ts recipes copy
See `RECIPES` in `src/engine/kit/camera.ts` (each has a `note` naming the reference shot). The mix of recipe weights reproduces the measured shot-size mix (grammar walk of 4000 shots: WS 24.8, MS 27.2, INS 25.5,
CU 11.2, EWS 9.2, ECU 2.1 vs measured 24.5 / 25.8 / 25.8 / 10.6 / 10.6 / 2.6).

## Not measured / honest limits
- Camera height in metres and absolute FOV for macro/landscape shots (needs a known object or two VPs).
- Orbit amount and crane amount are estimated by eye (6-10 examples each), not tracked.
- The tracker follows the dominant plane: where a foreground object slides across a stationary background (OTS shots) the measured "pan" is the larger layer.
- Cut detection is conservative (lower bound), dissolve vs whip classification is heuristic (alpha-blend fit at 54x96 gray/colour thumbnails).
