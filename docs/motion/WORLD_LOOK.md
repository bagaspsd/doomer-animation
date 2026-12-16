# WORLD / PROPS / LOOK spec, round 2 (all numbers measured on full-resolution frames)

Primary references: japan.mp4, memory.mp4, lottery.mp4. Extra evidence: railroads.mp4 (upload 48b725ab), tickets.mp4 (upload 95961c48). Control: our Titanic (out/titanic2/c12_av.mp4, out/full_sheet stills, fresh stills f60/f300/f480/f3330/f3480/f3690) and the new draft out/titanic2/mt10.mp4.
Frames: ffmpeg PNGs at 1080x1920 (1 fps for all five videos = 61/78/58/65/63 frames; 3 fps for head search = 182/233/173; shot frames = 3 per shot; 5 fps windows for light shafts). No compressed contact sheets were used for any number. Sheets were used only to label shots.
Scripts (all in scripts/motion/, run with the venv python that has cv2): look_metrics.py (per-frame metrics), look_gate.py (pass/fail gate), inkmod.py (ink analysis), measure_ink.py, measure_heads.py, measure_depth.py, measure_light.py, measure_shafts.py, measure_bands.py, validate_ink.py, extract_palettes.py. Raw per-frame results: docs/motion/data/*.json. Side-by-sides: docs/motion/img/cmp1..cmp5, mt10_sheet.jpg, ref_railroads_0.jpg, ref_tickets_2.jpg.

## 0. Summary
The references are 3D-rendered, inked, cel-shaded places. Every shot is a bounded room, street, boat or pool dressed with labelled physical props; information and emphasis are always carried by an object in the room. Characters carry a thick near-black violet ink line (limbs ~19-20 px ridge thickness, ~22-25 px half-max), props a medium line, architecture a thin line. The three references are consistent with each other on the measured numbers; tickets agrees too; railroads agrees on object-based information but is rendered more photographically (see section 10).
Our Titanic: the full-film frames fail the world gate in 7 of 11 windows (empty sea/sky, floating icons, un-inked chart blocks); the 10 s bridge test c12 passes the gate barely (2 of 6 defect tests); the new draft mt10 passes the defect tests but has a 1.43 s flat WHITE segment (6.57-8.0 s) and several numbers outside the reference bands (section 9).

## 1. Sets, dressing, foreground
- Every shot is a place: floor + wall/horizon + light source. Wide shots have 25-60 distinct objects (eye count, qualitative). Numeric proxy `n_objects` (closed inked regions of 0.1-50 % of the frame), window medians over 10 s: japan 15, memory 7.5, lottery 13, tickets 16, railroads 3; ours: full-film stills frame median 1, mt10 29. Reference band (p5-p95 of 35 reference windows) 2.4-24.1.
- Floors/walls are patterned (brick courses, tile grids, checker, terrazzo, planks); doors ~2.3 head heights tall (japan 14).
- FOREGROUND FRAMING ELEMENT (rule: an object clipped by a frame edge, >= ~3 % of the frame, in front of/occluding the subject, not the subject itself: desk front, chair back, scanner, black arm/microphone, hat brim, glass pane, door frame, clipped second character). Labelled for EVERY shot of the three references on the shot mid-frame (shot list from scene-change detection, 69/59/51 shots; files data/shots4.json, data/fg_manual.json):
  | video | shots | with FG | share of shots | share of screen time |
  |---|---|---|---|---|
  | japan | 69 | 41 | 59 % | 66 % (40.1 of 60.4 s) |
  | memory | 59 | 21 | 36 % | 51 % (39.5 of 77.8 s) |
  | lottery | 51 | 18 | 35 % | 39 % (22.6 of 57.7 s) |
  | pooled | 179 | 80 | 45 % | 52 % |
  Second, blind pass on 36 random shots using a DIFFERENT frame of the shot (30 % point, shuffled, data/fg2_meta.json): agreement 81 % (29/36), Cohen kappa 0.61, FG rate 53 % versus 44 % in pass 1 -> the true rate is about 45-55 % of shots; japan is highest because every desk shot has the desk in front. Rule for us: a foreground element in roughly half of all shots (>= 40 % of shots, >= 45 % of screen time).
- Transitions go through physical things (door, window, calendar page, thought sphere).

## 2. Never (checked in all 588 sheet frames + the 138 frames of railroads/tickets; no exception found)
No floating icon/emoji/arrow/badge/ring/block in empty space; no confetti except place-specific particles (rain, dust, fireworks over water); no flat coloured block standing in for an object; no unexplained symbol: numbers/letters exist only on clocks, calendars, phone screens, plaques, signs, labels, badges, gauges, counters, ledgers, tickets, maps, newspapers (railroads: "The Clickety Clack Line!", calendar MAY 1880, ALL ABOARD sign, UNION banner; tickets: Vault Buster scratch card with printed numbers, state road map whose gas-station pins are map symbols, phone keypad, ID badge, check "A Lucky Winner"). Charts are objects (ledger of SOLD stamps, cork board CLERKS | EVERYONE ELSE, fuse box HOPE/A-C/LUNCH/WI-FI/WORK/FRIENDS, gauge, odometer, FIRE pull-station with LABOR LAW padlock).

## 3. Ink (px at 1080 wide)
Method (scripts/motion/inkmod.py): ink = near-black (max channel < 75) AND darker than its 14 px surroundings by 22; dark FILLS removed by a 36 px opening (hull, hair, night walls no longer count); thickness = local thickness (largest inscribed disc covering each ridge pixel x 2 - 1); strokes classed by shape: limb (>= 16 px), straight (long, straight: architecture/furniture), round (outline of closed round shapes: heads, clocks, lamp shades), other (curves of props/characters).
Validation (scripts/motion/validate_ink.py):
- synthetic rings of known width (3-20 px, three backgrounds, blur+JPEG): width recovered within +-0.5 px in all 36 cases; centre-line wobble recovered at 59 % of true rms with a noise floor of 0.1-0.15 px (so reported wobble is divided by 0.59 where marked "cal").
- real frames: ridge thickness versus an independent half-maximum width of the luma dip along the stroke normal, 40 frames x 120 samples per video (japan/memory/lottery): straight strokes n=477/422/467 corr 0.88/0.70/0.90; limbs n=164/170/108 corr 0.77/0.76/0.77; round n=25/35 corr 0.74/0.96; other (thin curves) corr 0.5-0.56. Bias: ridge thickness is LOWER than half-max width by 2.0-2.8 px (limb), 2.0-3.8 (straight), 2.4-3.6 (round), 4.2 (other). Median |diff| 1.5-2.5 px. So ridge numbers are lower bounds; add ~2-3 px for the visible width.
- hand reads of V-channel profiles (japan 14: head outline 9 px at the left, 14 px on top, 24 px on the right; door frame 3 px; box side 9-10 px, box top 4 px) agree with the estimator.
Results, per-frame class medians averaged over frames (mean [p10-p90]), n = 55-65 frames per video with that class:
| class | japan | memory | lottery | railroads | tickets | ours (63 frames) |
|---|---|---|---|---|---|---|
| limb (sticks) ridge px | 19.5 [17.4-21.9] | 19.3 [17.0-21.8] | 19.3 [17.1-23.0] | 19.0 [17.4-21.0] | 19.2 [17.0-21.8] | 19.8 [17.4-23.0] |
| straight lines (architecture/furniture) | 4.3 [1-9] | 5.2 [1-9] | 5.8 [1-9] | 2.4 [1-5] | 5.3 [3-10.6] | 4.7 [1-11] |
| other curves | 2.5 [1-4.6] | 1.9 [1-3.1] | 2.2 [1-5] | 1.4 [1-2.5] | 1.6 [1-3] | 2.9 [1-4.6] |
- Limb sticks: 19-20 px ridge = ~22-25 px visible in all five videos and in ours: no difference.
- Head outline (closed round shapes of diameter >= 180 px, radial run of near-black pixels on the upper 2/3 of the outline; 3 fps frames; data/heads_fr3.json): japan 36 shapes in 34 frames: per-shape median 14.9 px (p10 8.2, p90 24.8); memory 31 in 31 frames: 8.3 (3.5-16.0); lottery 17 in 16 frames: 10.8 (5.9-14.5). Around one head the width varies strongly: per-shape p10 7.3/4.9/6.6 and p90 22.4/22.7/20.6 (variable-width line, thickest on the shadow side). Cleanest uniform heads (p90-p10 <= 4.5 px; lottery t0002/t0003/t0016 at 1 fps) are 9.5-14.5 px. Ours (clean closeups, 5 frames): 11.5 px median (10.7-17.4): same.
- Centre-line wobble: on the smoothest heads (lottery) 0.25-0.42 px uncalibrated (noise floor ~0.3): the line has NO hand wobble; irregular values elsewhere come from merged hair/neck/neighbour shapes and are not a property of the line. Architecture strokes: wobble 0.46 px rms (noise floor) in every video, ours 0.46: perfectly straight everywhere.
- Ink colour (median RGB of ridge pixels, per frame; mean over frames [p10-p90 of frame values]): japan (29,22,38) [(13,12,22)-(42,30,50)] = #1d1626; memory (27,19,37) [(6,9,17)-(44,29,53)]; lottery (35,25,39) [(19,16,24)-(45,33,50)]; railroads (44,27,36); tickets (37,22,32); ours (17,10,20) [(5,4,4)-(32,19,42)]. The references' ink is a dark violet-brown (R ~ G+8, B ~ R+3..8), never pure black; ours is darker (R,G,B about 11 lower). Use #1d1626 (29,22,38) for characters.
- Hierarchy (ridge numbers, window medians of ink_thin <= 4.5 px / ink_mid 4.5-9.5 / ink_thick > 9.5): refs 0.58-0.61 / 0.19-0.22 / 0.16-0.20; ours (stills) 0.60 / 0.26 / 0.076; mt10 0.42 / 0.29 / 0.24.

## 4. Tone bands on surfaces (26 hand-placed ROIs on full-res frames, 3 videos; data/bands.json)
Method: median blur 5, ink pixels excluded, Lab modes merged within dE 7, bands = modes >= 4 % of the ROI; a "tone step" = consecutive modes >= 6 L apart (smaller gaps are gradient/texture).
Summary (tone steps): walls n=8 mean 1.6 (1-2); floors n=5 mean 1.6 (1-2); props n=11 mean 2.7 (1-6); ceilings n=2 mean 1.5. Walls and floors are ONE flat tone + a soft lighting gradient or a second lit tone (brick tint steps 4-9 L); props use 2-4 tones (counter top 2, red awning 2-3, lounger cushion 4, red shirt 6, coral seat 6 with 5 small steps of 8-15 L); the off-band share (gradient/texture not captured by modes) is 0-5 % on flat walls/floors and 10-38 % on lit props (window-lit shopfront 37 %, cubby wall 38 %).
| frame (fr1/<video>/) | surface | ROI x0,y0,x1,y1 @1080x1920 | tone steps (L gap >= 6) | L gaps between bands | off-band share (gradient/texture) |
|---|---|---|---|---|---|
| t0046.png | wall:green_brick | [700, 100, 1060, 500] | 2 | [8.5] | 0.046 |
| t0046.png | floor:blue_tile | [50, 1500, 350, 1800] | 1 | [] | 0.052 |
| t0046.png | prop:desk_top | [200, 760, 700, 900] | 2 | [4.7, 0.8, 20.9] | 0.094 |
| t0046.png | prop:chair_seat | [500, 1080, 880, 1280] | 1 | [] | 0.022 |
| t0033.png | ceiling:tiles | [150, 380, 900, 640] | 2 | [8.5] | 0.066 |
| t0033.png | wall:peach_corridor | [200, 100, 450, 380] | 1 | [5.1] | 0.005 |
| t0033.png | floor:blue_carpet | [450, 1550, 850, 1850] | 2 | [44.2] | 0.047 |
| t0010.png | wall:brick_night | [0, 50, 150, 300] | 2 | [19.6] | 0.029 |
| t0010.png | prop:red_awning | [520, 520, 900, 640] | 4 | [7.4, 8.5, 9.2, 0.6] | 0.213 |
| t0010.png | floor:wet_sidewalk | [600, 1500, 1000, 1900] | 2 | [1.9, 13.7] | 0.11 |
| t0010.png | prop:lit_shopfront | [380, 600, 780, 800] | 3 | [1.6, 49.1, 17.4] | 0.374 |
| t0019.png | wall:sky_gradient | [0, 20, 400, 200] | 1 | [] | 0.015 |
| t0019.png | prop:lounger_cushion | [100, 1350, 650, 1480] | 2 | [20.5, 5.7, 3.6] | 0.184 |
| t0019.png | floor:deck | [650, 1550, 1050, 1850] | 1 | [] | 0.042 |
| t0004.png | prop:counter_top | [350, 1500, 850, 1900] | 2 | [7.1] | 0.0 |
| t0004.png | wall:cubby_grid | [30, 320, 480, 900] | 2 | [4.2, 1.8, 6.7, 2.0] | 0.379 |
| t0002.png | prop:counter_top | [50, 1500, 900, 1850] | 4 | [7.2, 6.9, 8.2] | 0.028 |
| t0002.png | prop:red_shirt | [150, 420, 480, 660] | 2 | [28.1, 4.5, 3.4, 4.8] | 0.241 |
| t0002.png | wall:wood_panel | [30, 330, 300, 450] | 2 | [6.6, 3.6, 3.0, 2.6] | 0.137 |
| t0030.png | wall:teal | [100, 100, 480, 400] | 1 | [4.3] | 0.003 |
| t0030.png | prop:counter_white | [500, 1620, 1000, 1900] | 1 | [5.3, 3.4] | 0.042 |
| t0030.png | prop:claim_form_paper | [60, 1480, 360, 1700] | 3 | [17.0, 54.0] | 0.044 |
| t0036.png | wall:yellow | [100, 360, 650, 500] | 2 | [0.5, 58.9] | 0.126 |
| t0036.png | floor:terrazzo | [100, 1550, 900, 1850] | 2 | [3.2, 6.2] | 0.109 |
| t0036.png | prop:coral_seat | [250, 1230, 430, 1320] | 6 | [8.1, 8.3, 8.9, 11.4, 15.3] | 0.272 |
| t0036.png | ceiling:tiles | [100, 30, 800, 120] | 1 | [] | 0.0 |

Face (1 japan frame): 52 % of the face pixels in one flat colour (231,229,230); no specular.

## 5. Light, colour, vignette
Per-video frame medians (p10-p90) from 1 fps frames:
| metric | japan | memory | lottery | railroads | tickets | ours stills | mt10 |
|---|---|---|---|---|---|---|---|
| sat_mean | 0.405 (.29-.62) | 0.531 (.36-.68) | 0.438 (.35-.62) | 0.485 | 0.505 | 0.602 (.40-.74) | 0.592 |
| rms_contrast | 52.8 | 52.3 | 58.0 | 52.5 | 61.7 | 51.2 | 70.3 |
| flat_frac | 0.783 | 0.768 | 0.745 | 0.648 | 0.711 | 0.714 | 0.699 |
| tone_colors90 | 55 | 74 | 90 | 98 | 69 | 80 | 77 |
- Palettes per scene: docs/motion/palettes.json (japan 12, memory 18, lottery 10, railroads 10, tickets 10 scenes; 6 colours + light/shadow hex each).
- Key/fill: warm key, cool fill; shadow hue shift (B-R darkest 30 % minus brightest 30 %): refs -84/-48/-15; ours -60..-83; mt10 -96.
- GLOW around bright light blobs (luma >= 245, outside the caption band; radial mean-luma profile in 10 px bins; background annulus 350-450 px; r50/r10 = radius from the blob edge where the excess over background drops to 50 %/10 %; data/light_*.json; one frame per 2 s):
  | video | blobs / frames | blob radius px | excess over bg (luma) | r50 mean [p10-p90] px | r10 mean [p10-p90] px |
  |---|---|---|---|---|---|
  | japan | 18 / 10 | 40 | 56 | 143 [32-283] | 286 [55-385] |
  | memory | 22 / 11 | 31 | 98 | 182 [38-313] | 258 [66-374] |
  | lottery | 19 / 11 | 44 | 71 | 86 [25-201] | 155 [35-317] |
  | railroads | 32 / 15 | 52 | 59 | 69 [25-135] | 143 [35-298] |
  | tickets | 32 / 12 | 35 | 71 | 75 [25-181] | 121 [35-254] |
  | ours | 8 / 4 | 22 | 53 | 76 [33-148] | 201 [47-365] |
  Rule: a lamp/window glow reaches r50 ~ 90-180 px and r10 ~ 150-290 px from the lamp edge (lamp radius 30-45 px) with +55-100 luma at the edge; ours has 2-3x fewer glow sources.
- LIGHT SHAFTS / BLINDS STRIPES (lock-in of the dominant periodic band in the band-passed luma; period 24-400 px; frames sampled at 5 fps: lottery 43.2-52.2 s, memory 13.5-16.5 s; data/shafts_stripes.json): lottery cork-wall blinds, 16 frames with a consistent orientation (t005-t012, t022-t023, t028-t033 of the 5 fps window): stripe lines at 64.2 deg from vertical (p10-p90 62.5-66.9), period 168 px (94-245), amplitude 10.3 luma (4.4-19.1) = screen-alpha 0.080 (0.033-0.151) on a mean luma of 123; memory skyline shafts, 15 frames: period 169 px (133-201), amplitude 3.3 luma, alpha 0.023 (0.013-0.040) globally (diluted by the area fraction the shafts cover; local contrast is higher).
- WINDOW LIGHT PATCH (japan, hard parallelogram on the brick wall; mask = warm saturated pixels; frames 10.4-13.8 s (17 frames, 14 % of the frame) and 33.2-37.4 s (16 frames, 7 %); data/shafts_patch.json): luma lift x1.17 (1.16-1.18) and x1.10 (1.06-1.15) inside versus a 25-60 px ring outside, saturation 0.71 / 0.84 inside versus 0.37 / 0.54 outside (the patch is mostly a saturation/warmth overlay), edge 10-90 % width 54 px (42-60) and 43 px (36-46) measured over the whole boundary (upper bound, includes boundary shape).
- RIM LIGHT (closed round shapes: heads; luma of the inner 0-6 px band minus the plateau at 25-45 px depth, 12 sectors, best sector; rim present if >= 12 luma; width = depth where the excess halves, 3 px bins): japan 2 of 10 heads (width 26 px), memory 2 of 8 (15.5), lottery 3 of 6 (32), tickets 1 of 4 (26), railroads 0 of 0 detected; ours 0 of 4 (mean excess 0.2 luma). Rim light exists in roughly 25-50 % of the detected heads, 15-32 px wide; ours has none. (head count is small: heads are only detected when the outline is closed.)
- CONTACT SHADOW: radial luma profile (ellipse 1:1.6, 25 px bins up to 200 px, ink excluded, floor below the foot) around 11 foot/wheel contact points in 7 full-res frames (japan 5.6 s x2, 16.8, 43.4, 53.1 x2; memory 12.2, 33.8 x2; lottery 38.1 x2; data/feet_prof.json): outer-minus-inner luma -17.5 ... +5 (a shadow disc would give >= +10): NO contact-shadow ellipse in any of them. Wet street (memory) shows mirror reflections of characters and lights instead.
- VIGNETTE rendered or post? Flat-region fit Y(r)=Y0(1-k r^2) per colour cluster (linear luminance, r from frame centre; clusters from flat patches; data/light_*.json, frames every 2 s): k mean [p10-p90] japan 0.13 [-0.02,0.28] (29 frames), memory 0.12 [-0.01,0.32] (20), lottery 0.07 [-0.13,0.31] (20), railroads 0.12 [-0.04,0.27] (16), tickets [-0.12,0.29] (14); within-frame spread of k between surfaces / |mean k| (median): 0.60 / 0.53 / 1.35 / 0.78 / 1.09. A uniform post vignette would give the same k on every surface (spread << 1); the references' darkening differs from surface to surface by 50-135 % of its mean: it is rendered lighting fall-off (lamp pools, window light) plus at most a weak overlay. OURS: k 0.21 [0.06-0.34] (19 frames), spread 0.41: darker and more uniform = a post vignette stronger than the references. Reduce the post vignette to k <= 0.1 and let the light do the dark corners. Saturation: ref sat_mean p90 0.62-0.68, ours 0.74 (not tested against radius).
- GRAIN (flat-region std, mp4 vs mp4 only): refs 0.32/0.39/0.39 (p95 over windows 0.456); ours c12 0.49, mt10 0.475 (above the reference p95).

## 6. Depth cues
- Edge-spread blur estimator (scripts/motion/measure_depth.py: for every Canny edge, step height between plateaus / peak gradient -> Gaussian sigma; sharp edges: sigma 1.05 japan, 1.21 memory, 1.14 lottery, 1.15 railroads, 1.12 tickets, ours 1.18: identical rendering sharpness). 31/39/29/33/32/32 frames.
- DoF blur radius (sigma of the blurred edges, only frames where > 50 % of the strong edges are blurred): memory 15 frames sigma 6.7 px (p10 5.3, p90 9.7); lottery 9 frames 5.1 (4.5-5.6); tickets 6 frames 5.3 (4.8-5.8); railroads 18 frames 6.4 (5.1-7.7); japan 2 frames 7.2 (6.7-7.8; japan rarely defocuses); ours 26 frames 6.9 (5.0-9.4). Defocus sigma 5-7 px at 1080 wide (up to 10 for the heaviest) in the references AND ours: our blur RADIUS is right.
- But the SHARE of blurred strong edges per frame: japan 0.24, memory 0.42, lottery 0.37, tickets 0.36, railroads 0.51 versus ours 0.66 (p10-p90 .25-.78): our frames are blurrier on more of the image (sea foam, clouds, soft light) than the references except railroads.
- Perspective: wide-angle, converging verticals; overlapping planes. Atmospheric haze only outdoors in depth.

## 7. Character integration
Characters take the room light: tinted on the key side, cool tint in shadow (japan 121-128, memory 129-141); rim light 15-32 px on ~25-50 % of heads; NO contact shadow disc (section 5): grounding is by perspective, floor texture and (wet streets) reflection. Ours: no rim, no reflections.

## 8. Numbers to hit (window medians; band = p5-p95 of the 35 reference windows (10 s windows of the 1 fps frames of japan+memory+lottery), widened 10 %) 
| metric | lo | hi | median |
|---|---|---|---|
| ink_cov | 0.023 | 0.083 | 0.061 |
| ink_thin | 0.378 | 0.770 | 0.611 |
| ink_mid | 0.136 | 0.339 | 0.206 |
| ink_thick | 0.056 | 0.353 | 0.164 |
| outline_p90 | 8.145 | 17.869 | 13.394 |
| bare_edge_frac | 0.137 | 0.628 | 0.367 |
| strong_edge_density | 0.013 | 0.040 | 0.023 |
| n_objects | 2.445 | 24.105 | 9.500 |
| inked_area_frac | -0.031 | 0.462 | 0.181 |
| flat_frac | 0.575 | 0.860 | 0.771 |
| tone_colors90 | 42.855 | 104.595 | 71.000 |
| sat_mean | 0.328 | 0.637 | 0.482 |
| rms_contrast | 37.464 | 73.473 | 53.272 |
| luma_p50 | 34.155 | 194.295 | 119.500 |
| edge_density | 0.010 | 0.029 | 0.016 |

## 9. Gate (scripts/motion/look_gate.py) and what fails
Single frames overlap too much (leave-one-reference-out false reject of the 15 two-sided bands at >= 3 outliers: 29 % of windows), so the PRIMARY gate is six one-sided DEFECT tests on 10 s windows; limits = p95/p5 of all reference window medians: bare_edge_frac > 0.587 (objects drawn without ink), n_objects < 4.25 (empty world), ink_cov < 0.0279 (too little ink), sat_mean > 0.612, outline_p90 < 8.96 px, ink_thick < 0.080. A window FAILS at >= 3 of 6; a clip FAILS at >= 50 % failing windows or > 2 % blank frames (rms contrast < 5).
Measured: leave-one-reference-out false reject 4/35 windows (11 %); held-out tickets 1/11; railroads 4/12 (it is a different, more photographic look); references themselves: japan 0/11, memory 1/14, lottery 0/10 windows fail; OUR full-film stills (63 frames, 11 windows) FAIL in 7/11 windows (empty sea/sky, charts, icons); c12 (10 s bridge test) passes with 2/6 triggered (n_objects 4.0, sat_mean 0.686) - borderline, the gate is weak on it.
mt10.mp4 (look_metrics --fps 3, 30 frames, scripts/motion/look_metrics.py + look_gate.py check):
- FAIL: flat WHITE frames: 86 consecutive frames (6.57-8.0 s at 60 fps; frames 394-479) = 13.3 % of the 3 fps samples (rms_contrast < 5) - clip fails the blank-frame test. (fix the render)
- FAIL (outside the reference band): ink_cov 0.121 > 0.083; n_objects 29 > 24.1; inked_area_frac 0.847 > 0.462 (huge inked closed regions: close-ups); grain_std 0.475 > 0.456.
- at the limit: rms_contrast 70.3 (limit 73.5); luma_bands 14 (ref p95 14); sat_mean 0.592 (defect limit 0.612, band 0.637).
- PASS: ink_thin 0.419 / ink_mid 0.288 / ink_thick 0.239 (bands .38-.77 / .14-.34 / .06-.35), outline_p90 14.2, bare_edge_frac 0.324, edge_density 0.023, strong_edge_density 0.031, flat_frac 0.699, tone_colors90 77, vignette 0.75, shadow_hue_shift -96. Defect tests triggered: 0/6.
- Not covered by any number: rim light (check by eye/ rim measurement), contact shadow (refs have none), floating objects (visual checklist).

## 10. Do railroads and tickets agree with the three references?
Yes on principles, partly on numbers. Both are inked 3D worlds where every symbol is an object (see section 2), foreground elements in about half of the shots, glow around lamps (r50 69-75 px), same limb stick width (19.0/19.2 px ridge), same sharp-edge sigma (1.1). Tickets matches japan/memory/lottery on ink_thick 0.125, sat 0.505, flat 0.71, with more ink (ink_cov 0.094) and denser objects (16). Railroads is more rendered: ink_thick 0.072, outline_p90 9, flat_frac 0.648, n_objects 3, bare_edge_frac 0.56, strong_edge_density 0.042 (gravel/rock texture, glossy rails, motion blur); 4/12 of its windows fail our defect gate. NOTE: several of railroads' numbers equal ours (ink_thick 0.072 vs 0.076, outline_p90 9 vs 9, bare_edge 0.56 vs 0.565): the Titanic look resembles railroads, not the three primary references. Follow the primary three.

## 11. Residual limits (each with two independent attempts)
See handoff file /home/user/ws/r13/handoff/world-props-look.md.
