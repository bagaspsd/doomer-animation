# MALAYSIA Vioball reference: frame-by-frame study (Phase 1)

Source: `assets/references/mal/%04d.png` (576x576, 30 fps, 1183 frames, 39.43 s). Frame n is shown at t = (n-1)/30 s. All images cited live in `study/evidence/` (local only, git-ignored; third-party frames). Data and scripts used: `study/cam_mal.json`, `study/mal_scripts/*` (det.py ball components, sub.py subtitle letters, aud.py/sync.py audio, camcum.json cumulative camera, geo.json landmass colours, sync_rows.json event/onset table).

Method honesty. "Measured" = computed from pixels by script. "Read" = read by eye from the named evidence strip, accurate to about +-3 frames / +-5 % of frame. Where a number could not be measured the reason is stated. Scale to our 1080-wide canvas = x1.875.

Corrections to `MEASURED_SO_FAR.md`:
- The ending is NOT a fade to white. Frames 1176-1183 are a +34 % push-in that lands on the exact hook framing: mean |f1 - f1183| = 2.97 (compression noise level; f1 vs f2 = 0.05; f1 vs f1100 = 41.8). The clip is a seamless LOOP. The Singapore ball rolls off in f1172-1177 (`mal_end_1172_1183.png`).
- "28 camera impact punches" is partly an ORB artefact (low inlier counts, see table 1.4). The usable camera events are in 1.4.

---------------------------------------------------------------------------------------------------

## 1. SECOND-BY-SECOND TIMELINE

### 1.1 Global structure (frames, seconds)

| Segment | Frames | Time (s) | What |
|---|---|---|---|
| Hook | 1-108 | 0.00-3.60 | Static tight view of Malay peninsula; hero + 3 durians; YouTube comment card; subtitle |
| Zoom-out + UK drop | 109-120 | 3.60-3.97 | Camera zooms out 36.6 %, UK ball drops in from top |
| Rivals | 120-335 | 3.97-11.13 | Locked wide view (zoom 0.627 of hook). UK on top, NL slides in left f217, PT slides in right f287 |
| Pan-in + zoom-out + triple stab | 336-410 | 11.2-13.6 | Tight view on hero (f340-387), snap back to wide (f388-391), NL+PT dash, 3 swords stab hero at f396, Malay land recolours yellow -> orange/green f399-400 |
| "Get up" dark | 431-548 | 14.3-18.3 | Whole frame darkens f431-441, hero lies rotated 90 deg with closed eyes, slow rise + growth, eyes open f508-548 |
| Power-up | 549-566 | 18.3-18.87 | Upright snap f550-553, brightness flash f554-557, map re-brightens, tanjak hat appears f563 |
| Title card | 567-606 | 18.87-20.17 | Hard cut to radial card (40 frames = 1.33 s): text MALAYSIA f567-590, swaps to BOLEH! f591-606 |
| Fight | 607-1014 | 20.2-33.8 | Hard cut + flash into wide map; ~21 beats (1.5) |
| Aftermath | 1015-1175 | 33.8-39.1 | Hard cut; static camera 160 frames; bandaged rivals, durian wall, SG cameo |
| Loop push-in | 1176-1183 | 39.1-39.43 | +34 % zoom, ends on frame ~= frame 1 |

### 1.2 Subtitles (measured with `sub.py`: white letters ringed by ink; pop-in = 2-frame scale ramp, e.g. f5 bbox 100 px wide -> f6 158 -> f7 163 final; no overshoot)

Style: white condensed sans (Bebas/Anton-like), letter height ~33 px at 576 (5.7 % of frame height; 62 px at 1080), thick black outline ~3 px (at 576), centred over the SPEAKER'S head (follows camera, e.g. f5 bbox x119-282,y172-205 above hero; f119 x227-347,y24-53 above UK). Hard swap of text, no fade. Off = instant removal (f109: count 3183 -> 0).

| Text | On (frame) | Off | Who speaks (position) |
|---|---|---|---|
| ONE FOR ME... | 5 (0.13 s) | 68 | Hero (above hero) |
| AND ONE FOR ME. | 69 (2.27 s) | 108 | Hero |
| MALAYSIA! | 119 (3.93 s) | ~149 | UK (above UK, top of frame) |
| HUH? | 150 | ~162 | Hero (right of hero) |
| I WANT | 165 | ~176 | UK |
| MY COLONY BACK. | 177 | ~213 | UK |
| YOUR COLONY? | 216 | ~247 | NL (left of hero) |
| I HAD IT | 249 | ~263 | NL |
| BEFORE YOU! | 264 | ~288 | NL |
| AND I HAD IT | ~289 | ~311 | PT (right) |
| BEFORE HIM! | ~312 | ~339 | PT (detector blind 315-335 because text sits on PT flag; read from `mal_rivals_214_345.png`) |
| I'M NOBODY'S | ~340 | ~362 | Hero |
| COLONY! | ~363 | 387 | Hero (detector: 363-387) |
| GET UP, MALAYSIA. | 451 | 483 | UK (voice) |
| YOU ARE THE TIGER | 490 | 524 | " |
| OF ASIA. | 525 | 548 | " |
| MALAYSIA (card title) | 568 | 590 | card |
| BOLEH! (card title) | 592 (swap diff 70.5 at f591, 42.7 at f592) | 606 | card |
| SORRY, MALAYSIA... | 1020 | ~1059 | UK/NL/PT group |
| AND DON'T TOUCH | 1060 | ~1085 | Hero |
| MY DURIAN. | 1086 | ~1116 | Hero |
| CAN I COME BACK? | 1117 | ~1149 | Singapore |
| NO. | 1150 | 1166 | Hero |

Comment card (top-left, YouTube style): drops from the top f6 (bottom edge y=22) -> f10 (77) -> f12 (85) -> settles f15 (87); no overshoot, ease-out ~6 frames; card box y 11-87, ~76 px tall, x ~140-440. Exits upward f106-111 (bottom edge 86 -> 19), gone f112, ease-in 6 frames. Visible f6-111.

### 1.3 Ball staging table (auto-measured components, `det.py`; normalised x,y = centre / 576; d = mean(width,height) of the inked flag body in px at 576; hat/weapon excluded)

| Frames (s) | Hero MY (x,y,d) | Others | Notes |
|---|---|---|---|
| 1-105 (0-3.5) | (0.37-0.38, 0.54-0.55, d152; w153-168, h137-155) | durians 3 balls on land to the right | hero idle bounce, see 3.1 |
| 106-120 (3.5-4.0) | glides (0.43,0.59,d138) -> (0.48,0.65,d112) | | camera zoom-out: hero shrinks 152 -> 112 |
| 121-215 (4-7.2) | (0.48-0.49, 0.65, d112) | UK (0.50,0.35, body d~118; hat on top) | all still |
| 217-286 (7.2-9.5) | (0.48,0.65,d112) | NL (0.15,0.55,d112) enters from left edge | NL first detected f217 as flat ellipse 145x77 |
| 287-335 (9.5-11.1) | (0.47,0.65,d112) | NL (0.14,0.55), PT (0.84-0.85,0.55,d113) enters right | PT first detected f287 as 144x80 |
| 336-387 (11.2-12.9) | (0.47,0.51,d137) after pan/zoom-in | NL (0.05,0.38,d96), PT (0.95,0.38,d96) at the frame edges, UK top | camera tight on hero |
| 388-420 (13-14) | (0.48-0.60,0.63,d120-122) | NL (0.19,0.58,d120), PT (0.89,0.54,d119) | after zoom-out all within frame, stab at f396 |
| 436-548 (14.5-18.3) | (0.60,0.63,d122) -> (0.63,0.46,d152) | NL, PT leave frame at left/right ~f440-450, UK leaves top ~f500-520 | hero rotated 90 deg, rises 100 px, grows +25 % (see 1.7) |
| 556-566 (18.5-18.9) | (0.49,0.48-0.57,d158-174) | | upright, tanjak appears f563 |
| 567-606 (18.9-20.2) | card: ball body ~227 px wide (39 % of frame), hat above, kris to the right; centre ~(0.51,0.68) | | static, `mal_card_580_full.png` |
| 607-613 (20.2-20.4) | wide view again: NL (0.08,0.54,d80), PT (0.92,0.55,d81) auto-detected; hero not auto-detected (visually near (0.5,0.6)) | UK at top | NL/PT d80 at f607-615 = zoom 1.0 of f607 camera |
| 614-1014 (20.5-33.8) | not auto-trackable (flood-fill leaks into hats; see 3.0). Coarse positions read from `mal_fight_*` strips in 1.5 | | |
| 1015-1175 (33.8-39.1) | hero (0.29,0.41,d130), static | UK hat (0.82,0.37), NL (0.89,0.32,d96), PT (0.78,0.44,d94) bandaged (cross plasters), 3 durians between hero and rivals; SG (0.41,0.65,d68) enters f1117 | |
| 1183 | hero (0.37,0.55) again | = frame 1 | loop |

Canvas fractions: hero diameter 26.6 % of canvas width in the hook, 19.4 % in the rivals view, 39 % (body only) on the title card. At 1080 that is 287 / 210 / 425 px.

### 1.4 Camera moves (measured from `cam_mal.json`; transform = prev -> curr in frame px; s>1 = zoom in; ORB can be fooled by moving balls when inliers < ~100)

| Frames | Time | Move | Numbers | Ease shape |
|---|---|---|---|---|
| 1-108 | 0-3.6 s | static | pan <=0.6 px/f | hold |
| 109-118 | 3.6-3.93 | ZOOM OUT | -36.6 % total, pan content +158,+185 px; peak 41.7 px/f at f114; per-frame zoom %: 0.8,1.6,2.8,4.3,5.7,6.0,7.7,6.0,3.4,4.1,2.6,1.4 | bell, peak/mean speed 2.1 (sharper than smoothstep 1.5): strong ease-in-out, 10-11 frames; no overshoot |
| 120-335 | 3.97-11.1 | static, 216 frames | pan <=0.6 px/f | hold (7.2 s) |
| 337-343 | 11.2-11.4 | PUNCH-IN + pan up | +11 % zoom, ty -115 px; f337-339 pan -24,-21,-19 px/f then zoom f340 +5.0, 3.4, 2.2, 0.9, 0.5 %/f | instant onset, exponential decay ratio ~0.68/frame = "impact punch / ease-out" |
| 344-387 | 11.4-12.9 | hold | tight view on hero | |
| 388-392 | 12.93-13.07 | ZOOM OUT snap | -18 % in 5 frames (2.7,4.0,5.8,4.4,2.6 %/f), pan +61,+113 px | bell, peak/mean 1.5 = smoothstep-like |
| 396-397 | 13.17 | micro punch at stab | 13.9 px/f, +0.5 % | 2 frames |
| 401 | 13.3 | micro punch | 11.6 px/f, +2.3 % | 1 frame |
| 430-441 | 14.3-14.67 | darkening (not a camera move) | see 1.6 | |
| 442-548 | 14.7-18.3 | hold with tiny drift | total zoom 0.988, ty -27 px over 107 frames | hold; the hero GROWS by himself (not camera) |
| 550-554 | 18.3-18.4 | upright snap/shake | tracker unreliable (inliers 48-224: ball rotates), pan 100-272 px/f artefact | visual: ball rotates 90 deg in ~3 frames (`mal_eyes_hero_440_564.png` f548 -> f552) |
| 566-572 | 18.87 | hard cut to card | | cut |
| 607 | 20.2 | hard cut from card to map | mean |diff| 70.7 | cut |
| 614-621 | 20.43-20.67 | PUNCH-IN dash cam | +71 % zoom, pan -176,-245 px; zoom %/f 7.0,13.2,13.1,10.0,6.9,3.9,3.3 | fast attack (2 frames), long decay = whip zoom to follow hero dash |
| 636-637 | 21.2 | punch pan | 29.9 px/f | 2 frames |
| 663-671 | 22.1-22.3 | zoom-out whip | -17.6 % (f668 alone -13.3 %), pan +154 px y | 1-frame snap |
| 677 | 22.5 | punch | 24.6 px/f | 1 frame |
| 703-707 | 23.4-23.5 | punch-in at landing | +13.7 %, peak f706 6.2 %/f | 4 frames |
| 748 | 24.9 | punch | 28 px/f, +5.4 % | 1 frame |
| 768-777 | 25.6-25.9 | whip pan after NL close-up | -246 px x, 57 px/f peak f770 | 9 frames; inliers drop to 12 at hard cut |
| 804-806 | 26.8 | punch | 35 px/f, ty -55 px | 3 frames |
| 825 | 27.5 | punch | 28.7 px/f, +8.3 % | 1 frame |
| 846-857 | 28.1-28.5 | WHIP LEFT | +251 px x, peak 105 px/f at f846, zoom -7.7 % | instant onset + long decay (12 frames) |
| 863-870 | 28.7 | follow pan | +137 px, 21 px/f | 8 frames |
| 885-889 | 29.5 | zoom-out punch | -11.4 %, 37 px/f | 5 frames |
| 911-917 | 30.3 | punch-in | +21.4 %, ty -186 px | 7 frames |
| 962-965 | 32.0 | hat-pop pan | 20.5 px/f | 4 frames |
| 973-980 | 32.4 | WHIP LEFT | -233 px x, peak 69.5 px/f f974 | 8 frames, follows UK launched left |
| 987 | 32.9 | punch | 30.2 px/f | 1 frame |
| 995-1006 | 33.1-33.5 | slow ZOOM OUT | -30.8 % total, 2.6 -> 3.7 (f999) -> 1.7 %/f | ease-out ~13 frames, reveals hero + hat |
| 1015 | 33.8 | hard cut to aftermath | | cut |
| 1016-1175 | 33.8-39.1 | static, 160 frames | pan <=0.8 px/f | hold (5.3 s) |
| 1176-1183 | 39.1-39.43 | PUSH-IN to hook framing | +34 %, 0.7,2.3,4.2,6.9,8.4,5.1,3.1,1.2 %/f | bell, peak at f1179; lands on frame-1 composition |

Whip/blur frames: f114-118 (zoom blur on map: `mal_whip_103_126.png` shows the map is slightly horizontally smeared and the UK ball is a red/white vertical blur at f113-114), f390-391 (blur lines), f614-620, f668-670, f751-754 (radial), f770, f846-860, f972-974 (horizontal 350 px smear). Camera never rotates.

### 1.5 Fight hit list (frames read at stride 3 from `mal_fight_0607_0726.png`, `mal_fight_0727_0846.png`, `mal_fight_0847_0966.png`, `mal_fight_0967_1018.png` plus stride-1 crops; +-3 frames)

| # | Frame (s) | Attacker -> victim, weapon | Camera | Effects |
|---|---|---|---|---|
| 0 | 607-613 | none, hold | static (diff <3, 5-frame hold) | hero upright with tanjak + kris, NL left, PT right |
| 1 | 614-622 | hero dashes at PT, kris vs PT rapier clash at f621-622 | zoom-in +71 % f614-621, follows | blur smear f616-620, 2 dust puffs at feet f617-620, thin white ring r~60 px + 8 radial ticks at the clash f622, gold sparks |
| 2 | 628-634 | bind (blades crossed), PT eyes round white f628-631 | hold | none |
| 3 | 637-648 | PT thrusts rapier (blade ~160 px, straight, with green hilt) -> hero | punch f636 (-44 px), f641,648 small | hero launched up and spinning ~180 deg f646-655; tanjak detaches f646-652 and re-seats; PT red blur dash f649 |
| 4 | 658-667 | hero (rotated) lands, strikes PT; PT flung left | follow | dust puffs at hero feet f661-664; 8-point white hit burst on PT f664; PT tilts ~40 deg f667-670 |
| 5 | 668-673 | PT knocked up-left | whip zoom-out f668 (-13 %) | |
| 6 | 677-679 | hero slash -> PT again | punch f677 | double thin white rings f678, PT spin-blur f679, PT exits left f680; recolour bloom of Malay land starts f679 (`mal_recolour_674_691.png`) |
| 7 | 680-686 | NL slash vs hero kris, blades cross like an X | follow | |
| 8 | 688-691 | hero dash/jump, lands f690 | | blur f688-689, dust puffs f690-691 |
| 9 | 697-709 | NL drops onto hero from top (blur at top f697, landing f706) | punch-in f703-707 | hero squashed flat (body 142x97, aspect 1.46 at f697), ring + crack + 2 dust puffs f706-715 (`mal_crack_704_730.png`) |
| 10 | 721-727 | NL knocked off, hero dashes | | large crack (r~90 px) drawn f721, dust puffs |
| 11 | 745-748 | hero slash -> NL, ring f748 | punch f748 | ring, NL eyes round |
| 12 | 751-766 | NL launched into the camera: scale x4+, ">" "<" squeezed eyes, spin | hard-cut-like (mean diff 50-59 at f751-752) | radial blur f751, white speed streaks, ball outline stays thick (x4 scale: ink ~6 % of ball) |
| 13 | 769-775 | camera whips to Borneo view, UK now the opponent | pan -246 px f768-777 | |
| 14 | 778-799 | duel poses UK sword up, hero kris wavy | hold | hero crouch/squash f782 with dust f784-790 |
| 15 | 799-807 | hero dash -> UK, clash f804-806 | punch f804 (ty -55) | smear ghost f803 (hero stretched ~60 px), thin translucent arcs, diamond sparks, `mal_slash_803_808.png` |
| 16 | 811 | clash ring | punch f811 | ring |
| 17 | 814-829 | hero launched up spinning f814-823; big double arcs f817, f826-829 | punch f825 | arcs radius ~100 px, ring f829 |
| 18 | 832-844 | pause: both eyes round, kris thrown above spinning (f835-844) | hold | |
| 19 | 846-857 | UK slash -> hero, ring f847, hero launched left, spinning blur f850-862, hat separate | WHIP left +251 px | |
| 20 | 862-874 | UK drops from top f862-868 with sword; hero tumbles f871; ring f874 (flat ellipse at feet) | follow pan 863-870 | |
| 21 | 877-883 | hero flattened pancake f880-883 (width ~200 px, aspect ~3), UK sword | punch f878-882 small | dust, crack lines on land f877-883 |
| 22 | 886-910 | exchange, hero thrown up f904-913 spinning | zoom-out f885-889, punch-in f911-917 (+21 %) | dust, blades |
| 23 | 919-928 | hero lands on UK (UK flattened, aspect ~1.7), bounces off f922-928 | punch f919 | ring + 2 dust puffs + cracks (strip `mal_fight_0847_0966.png`) |
| 24 | 931-945 | clash, hero dash f934, ring f940 | small punches f939, f945 | ring, cracks |
| 25 | 949-958 | hits f952, clash f955-958, ring f958 | f952 | sparks |
| 26 | 959-968 | HAT POP: hero strike -> UK top hat launched f960-961 | pan f962 | 5 white speed ticks under the hat (f961), see 3.5 |
| 27 | 971-980 | hero dash across frame f972 (350 px horizontal smear), hits UK; UK launched left | WHIP left -233 px f973-980 | 1-px white horizontal speed line ~300 px f973-978 |
| 28 | 987-990 | UK flies off, spinning | punch f987 | ring r~110 + 6 radial speed lines f988 |
| 29 | 991-1003 | hero flourishes kris; Borneo recolours blue -> yellow (bloom from kris tip) | slow zoom-out f995-1006 | |
| 30 | 1006-1014 | hold: hero + fallen top hat on land | hold | |

### 1.6 Power-up darkening (measured)

Mean luma (f429 105.3 -> f432 98.1 -> f435 78.8 -> f438 58.2 -> f441 43.9; holds 44 until f548). Duration f431-441 (11 frames, 0.37 s); profile ease-in-out (-7 / -19 / -21 / -14 per 3 frames). Mean RGB before (105.3, 94.7, 105.5), after (43.9, 40.3, 53.0). Sample pixels (same map spots): ocean RGB (65,77,110) -> (26,32,52); terracotta Sumatra #B1645A (177,100,90) -> #462927 (70,41,39); Malay green #2D874A -> #173126. Solving blend = (1-a)*src + a*C per channel from the two pixel pairs: 1-a = 0.40 (R), 0.46 (G), 0.56 (B), C ~ (0,0,~0), i.e. a near-black overlay at alpha ~0.5-0.6 with a slightly navy tint (kept more blue), NOT a pure multiply. Map colours remain distinguishable (ocean #1D233A vs land #462927).
Re-brighten f554-557: luma 43 -> 51.6 -> 70.4 -> 88.9 -> 93.3 (4 frames, ease-out, no overshoot), at the same time the map is recoloured (Malay north orange #E3782B, south green #2D874A, brighter than the pre-dark #CD8647).

### 1.7 Hero power-up lying phase (f442-548, measured in `det_all.json`)
Hero body bbox w x h: f442 115x129 -> f500 132x146 -> f546 144x159 (+25 % linear, ~0.27 px/f per axis); centre (344,362) -> (364,262): rises 100 px (-0.9 px/f, nearly linear) leaving the ground shadow behind; ball is rotated 90 deg (stripes vertical), eyes closed as black strokes until f504, open f508-511 (see 3.7).

### 1.8 Title card (f567-606)
- Start f567 (hard cut: mean luma 94.4 -> 41.1, diff 59.6), end f606 (next frame f607 diff 70.7). 40 frames = 1.33 s. NOT 1.0 s.
- Background: two navy tones in radial spokes, light spoke RGB (34,43,90), dark spoke (17,26,56); corners (20,28,58),(26,38,73). Spokes irregular width, converge on the ball centre; ~24-30 light wedges counted by eye (`mal_card_580_full.png`; FFT/polar fit not conclusive because the ball dominates, so count is approximate). No colour change during the card; pixels static (diff 0.2-0.4 per frame = codec noise), the hero does NOT move at all.
- Hero pose: tanjak on head, kris floating at right edge (blade vertical, gold pommel disc + brown grip), angry slit eyes. Ball body 227 px wide (39 % of canvas), ink 8.5 px = 3.7 % of ball diameter. Eye white shapes 69x43 and 67x44 px (aspect 1.6, each 30 % of ball width, 19 % of ball height).
- Text: white condensed bold with black outline at top centre (y ~65, cap height ~33 px, width ~135 px for MALAYSIA), watermark VIOBALL bottom centre (we do not copy).
- Text swap f591 (diff 70.5) / f592 (42.7) / f593 (8.3): 2-frame swap MALAYSIA -> BOLEH!, locked to a voice onset at t=19.667 s (offset -1 ms, see 4).

### 1.9 Aftermath, punchline, ending
- f1015 hard cut (diff 263 in cam row, inliers 8). Hero upright (0.29,0.41,d130), durian triple (green balls) laid between hero and rivals as a wall, UK (hat) top, NL right, PT lower: all with plaster crosses on the face, half-lidded eyes.
- Subtitles f1020-1166 (table 1.2). SG ball enters from the bottom f1117 (d68, flat-eyed), leaves f1172-1177.
- f1176-1183 push-in to the hook framing = loop point.

---------------------------------------------------------------------------------------------------

## 2. COHERENT STAGING (proved: one regional map, with the camera doing all the travelling)

Evidence: `mal_card_548_631.png`, `mal_fight_*.png`, geography table `study/mal_scripts/geo.json`, cumulative camera `camcum.json` (composition of per-frame ORB transforms; chain re-started at every hard cut f567/f607; caveat: drift when inliers < 25, treated as identity).

### 2.1 Map continuity
Same fixed map in the entire clip: Malay peninsula + Sumatra (terracotta) + Thailand/Burma (lavender) + Vietnam (tan) + Cambodia (teal) + Borneo. Nothing is regenerated per shot: the same coastlines reappear at every cut (f607 and f1015 hard cuts return to the same peninsula coastline). Landmass area share per second (k-means colours, tolerance 22):

| s | MY yellow | MY orange | MY green | Terracotta (Sumatra/Borneo S) | Borneo blue | Vietnam tan | Cambodia | Lavender |
|---|---|---|---|---|---|---|---|---|
| 0-3 | 7.1-7.7 | 0 | 0 | 3.5-4.3 | 0 | 0 | 0 | 3.8-4.0 |
| 4-10 (rivals) | 1.3-1.4 | 0.1 | 0 | 4.5-4.8 | 0 | 4.4-4.5 | 3.4-3.9 | 3.9-4.9 |
| 11-12 | 4.0 | 0.1 | 0.1 | 9.6 | 0 | 1.4 | 0.1 | 3.6-3.8 |
| 13 | 0 | 1.5 | 2.5 | 4.7 | 0 | 4.8 | 6.3 | 4.4 |
| 18 | 0 | 4.7 | 9.2 | 4.4 | 0 | 0 | 0 | 3.1 |
| 20-22 | 0-0.2 | 2.5 | 1.1-4.1 | 0.6-6.6 | 0-2.3 | 2.3-6.3 | 2.5-5.5 | 0.9-6 |
| 23-24 | 3.2-3.5 | 0.4-1 | 0 | 5.6-6.4 | 0-0.4 | 3.4-4 | 1.4-1.7 | 3.1-3.7 |
| 26-27 | 0.1-0.3 | 0 | 0 | 9.9-10.9 | 6.2-9.5 | 0.1-0.4 | 0.1 | 0.4-0.5 |
| 28-32 | 2.4-4.8 | 0 | 0 | 1.9-8.2 | 0-3.6 | 2.1-3.6 | 0.1-2.6 | 0.3-4.7 |
| 33-38 | 3.6-5.9 | 0 | 0 | 13.4-16.4 | 0.1 | 0-2.8 | 0-3.9 | 1.8-2.6 |
| 39 | 7.5 | 0 | 0 | 3.4 | 0 | 0.2 | 0 | 4.8 |

(Dark phase 14-17 s is dimmed, classes drop to 0.)
Territory colour story (all measured): Malay land yellow #F1B22D (0-12 s) -> stab f399-400 splits into orange N + green S -> stays orange/green through power-up (re-brightened f557) and the first 3 fight beats -> bloom back to yellow from f679 (starts at the southern tip, ~7 frames) -> Borneo appears blue #334E9B at f775-846 (British Borneo) -> turns yellow f991-1003 (bloom) -> aftermath all yellow. Recolouring is therefore the scoreboard of the fight.

### 2.2 Camera envelope
Cumulative camera in map-units of the first frame of each segment (576 = one frame width at zoom 1):

| Segment | Zoom range (rel. to segment start) | View-centre travel | Union of everything seen |
|---|---|---|---|
| Hook f1-108 | 0.985-1.0 | x 281-288, y 287-292 | 1.02 x 1.02 frames |
| Rivals f120-335 | 0.624-0.631 | x 238-243, y 218-221 | 1.61 x 1.60 hook-frames (= whole peninsula + Sumatra + Indochina) |
| Pan-in f336-387 | 0.633-0.714 | y 219-357 | 1.58 x 1.76 |
| Stab f388-430 | 0.57-0.69 | x 238-265, y 233-338 | 1.77 x 1.79 |
| Dark f430-549 | 0.635-0.697 | x 249-262, y 268-316 | 1.60 x 1.66 |
| FIGHT f607-1014 (cut chain restarted at f607) | 0.99-2.11 | x 154-514, y 199-367 | 1.22 x 1.14 frames of the f607 view; centre never leaves +-0.31 frame widths |
| Fight by thirds (f607-700 / 701-800 / 801-900 / 901-1014) | 1.0-1.98 / 1.61-1.83 / 1.60-2.11 / 0.99-2.07 | x 288-374 / 302-506 / 184-514 / 154-359 | 1.0x1.0 / 0.97x0.67 / 1.18x0.66 / 1.16x1.01 |

Result: the fight (13.6 s, ~21 beats) covers a total map window of only ~1.2 x 1.1 initial frame widths (peninsula + Gulf of Thailand + Vietnam + north Borneo + Sumatra). Characters are never teleported to random islands: the fight migrates slowly west-east-west (peninsula f607-740 -> Borneo f775-846 -> peninsula f862-1000 -> Borneo/peninsula f995-1014) through camera whips of 100-250 px, and zoom oscillates between ~1.0 (wide) and 2.1 (close). The per-second centre drifts in the fight: 21 s (351,290), 22 (333,227), 23 (320,266), 24 (373,279), 25 (388,273), 26 (500,259), 27 (493,274), 28 (387,272), 29 (207,273), 30 (195,299), 31 (217,343), 32 (237,335), 33 (338,349) (zoom 1.6-2.1, 0.99 at 33 s). Caveat: the chain loses lock at the NL close-up cut (f751-772, inliers 12), so the Borneo x-values (26-27 s) are +- ~0.1 frame; visually Borneo (blue/terracotta) is south-east of the peninsula in `mal_fight_0727_0846.png` and in f994-1012 of `mal_fight_0967_1018.png`, consistent.

### 2.3 Camera following knocked-back balls
- Hero dash f614: ball leaves frame centre at ~+150 px/f; the camera follows with onset lag 0-1 frame (zoom 7.0 % already at f614 same frame as ball motion starts) and decays over 7 frames: attack-then-decay (critically damped follow), ball ends near frame centre after 8 frames.
- UK launched left f972-980: ball exits at ~200 px/f, camera pan peaks at f974 (69.5 px/f) = lag 1-2 frames behind the launch (f972), decays over 6 frames to rest; UK is already off-frame (only the hat remains). Camera does not chase beyond the hero.
- Hero flung left f846-857: pan peak 105 px/f at f846 (the same frame as the ring), +251 px total in 12 frames, decay ~0.8/frame: the camera moves WITH the knocked ball and recentres on the landing spot (peninsula) rather than on the winner.
- Rule: camera onset = impact frame (+-1), then exponential decay (~0.7-0.8/frame), never overshoots; between impacts it holds still or makes <1 px/f drift.

---------------------------------------------------------------------------------------------------

## 3. ANIMATION MEASUREMENTS

### 3.0 What could not be auto-measured
Ball body tracking in the fight failed: the flood-fill of inked regions leaks into the top-hat/tanjak interiors (UK hat top is grey #3B3A47, not ink) and the strong blur frames have no closed outline (checked on `ov1.png` overlay: tracker locked onto the hat). Squash numbers for fight poses below are therefore read from bounding boxes of frames visible in the evidence strips (+-5 px) where marked "read".

### 3.1 Squash / stretch / bounce (measured on tracked body bboxes, d = diameter px at 576)

| Pose | Frames | Body w x h (aspect w/h) | Source |
|---|---|---|---|
| Hero idle (hook) | f1-107 | w 153-168, h 137-155; aspect p5/p50/p95 = 1.03/1.11/1.20 | measured |
| ... oscillation | | period 13.4-14 frames (FFT 2.24 Hz) = 0.4644 s beat (13.93 f); cy std 2.5 px; sine fit amp: aspect 0.035, cy 1.46 px; squash peak is 44 ms (1.3 f) BEFORE the kick grid | measured (`sync.py`, grid offset 0.285 s) |
| Hero idle (rivals) | f130-215 / 230-335 | w 115-128, h 96-113 (aspect 1.02-1.37 incl. outliers); cy std 1.1 px; period 43-53 frames, no autocorrelation peak at the beat: weaker idle | measured |
| UK drop-in | f113-119 | red/white vertical blur at top f113-114; body detected f119 w139 h62 (aspect 2.2, hat hides top) -> f120 149x68 -> f121 120x75 -> f123 114x79 -> f125 114x81 -> idle 118-141 x 77-81 | measured (settle ~6 frames) |
| NL slide-in landing | f217-226 | 145x77 (1.88) -> 135x86 (1.57) -> 123x100 (1.23) -> 116x109 (1.06) -> 112x115 (0.97) -> 111x119 (0.93, min aspect, f222-223) -> 112x119 -> 113x113 -> 118x107 (1.10) -> 118x105 (1.12 idle) | measured; spring: squash 1.88 -> overshoot 0.93 -> settle 1.12 in 10 frames; area (w*h) 11165 -> 13209 -> 12390: ~+18 % at peak stretch (bbox, not volume preserving) |
| PT slide-in landing | f287-300 | 144x80 (1.80) -> 138x86 -> 130x94 -> 123x101 -> 119x107 -> 115x113 (1.02, f292) -> 117x111 -> 114x115 (0.99, f295) -> 116x111 (1.05) | measured; 6 frames to neutral, overshoot only 1 % |
| Hero flat under NL | f697 | body 142x97 (1.46) | measured |
| Hero pancake | f880-883 | width ~200, height ~55 (aspect ~3.5) | read from `mal_fight_0847_0966.png` |
| UK squashed by hero | f919 | aspect ~1.7 | read |
| NL launched at camera | f748-766 | diameter 120 -> ~500+ px (x4+) in ~8 frames, aspect 1.0-1.1 plus tilt | read (`mal_fight_0727_0846.png`) |
| Dash stretch | f803 | hero w ~150 -> ghost ~210 along motion | read |

Landing/hit poses last 1-3 frames at extreme (aspect >=1.5) and relax in 6-10 frames. Idle bounce is a continuous +-5 % vertical squash on the beat.

### 3.2 Hit-stop
`cam_mal.json` col 5 = mean |frame diff|. Fight frames: p1/p5/p25/p50 = 2.1/5.3/9.9/13.6. Frames with diff < 3.2 in the fight: only f608-613 (the opening hold, diff 1.0-2.6, 6 frames) and f791-793 (2.1-2.8, 3 frames: duel pose hold). Impact frames show NO duplicate-frame holds: diff at f621-623 = 20.8/14.2/13.6; f747-749 13.6/18.9/15.4; f845-847 18.1/23.4/19.9; f919 21.8; f987 18.4. Largest local dips relative to neighbours: f613 (1.1 vs 8.2) = last frame before the dash, f629 (3.6 vs 8.7), f741 (3.6 vs 8.8). Conclusion (measured): there are NO full-frame freeze frames at impacts; no run of >=2 identical frames anywhere in the fight except the opening hold. Impact emphasis comes from camera punch + ring + sparks + smear, not from freezing. Hit-stop frames needed at 60 fps = 0 (reference is 30 fps and uses none). Sub-region (ball-only) freezes cannot be separated from camera shake with this data; not measured.

### 3.3 Anticipation
Read from strips: hero crouch/squash before dash at f782-790 (`mal_fight_0727_0846.png`, hero body wider/flatter, dust at feet, 6-8 frames) before dash f799-806; kris pulled back f798 (blade behind ball) before the thrust; UK sword raised vertical f778-796 before slash. Dash start has NO wind-up frames before f614 except the 6-frame hold f608-613: dash begins in a single frame with 7 % zoom already applied.

### 3.4 Slash arcs and weapon smears (measured on f804, f803; `mal_slash_803_808.png`)
- Look: thin translucent white crescent, tapered at both ends, NOT a cone and NOT filled. f804 arc: bbox 181 x 62 px (chord 181, arc length ~200 px = 0.4 of frame), area 1948 px2 -> mean feathered thickness ~10 px; vertical profile FWHM 8-13 px in the body, 6 px at the tail; peak opacity ~0.22-0.42 in the body, max 0.52-0.56 (pixel (157,170,196) over ocean (75,89,126) = 46-54 % white). f803: wider soft streak (35 px tall, 40 % alpha) while the ball is smeared.
- Lifetime: arc visible f803-807 (4-5 frames), fading, replaced by diamond sparks f804-808 (4-pointed white slivers 8-14 px long, 3-5 per frame, drifting outward, 2-3 frames each).
- Relation to blade: arcs trail the blade path from the hand-less hilt (the kris pommel gold disc), radius ~ blade length (~95 px kris, ~115 px sabre); arc appears one frame after the blade has passed.
- Weapons have no hand: pommel+guard disc (gold/orange for NL, red for UK, green for PT, gold with brown grip for the kris) overlaps the ball's outline at the edge (no hand, no arm); blade inked 3 px, silver fill (light grey gradient). Kris is a wavy blade (~5 waves, visual), light-grey silver fill with ink outline (`mal_card_580_full.png`).

### 3.5 Hat pop (f958-994; `mal_hatpop_958_994.png`)
UK top hat: leaves head f960-961 (the hero strike), 5 white speed ticks under it (f961, `fan` lines), rises to the top of frame by f964-966 (apex f966-968 at the top edge; camera also pans), rotates slowly (tilt grows steadily, angles not measured), drifts down-left f974-986 (blur streak f974-976), settles on the land f990-994 and stays upright, brim down, until f1014. Total flight ~30 frames (1 s); no bounce visible. Tanjak pops at f646-652: tilts off, re-seated within ~8 frames.

### 3.6 Dash afterimage / motion blur
Pure directional (horizontal) blur plus colour streaks. f972: smear ~350 px long (hero dash across 0.6 frame in 1 frame, 100 % shutter); f649 PT: red horizontal blur ~100 px; f803 hero ~60 px. No separate afterimage copies; a single 1-px white speed line (length ~150-300 px) accompanies the fastest dashes f973-978. Radial blur on camera-bound flights f751.

### 3.7 Ground cracks, rings, dust (f706-724; `mal_crack_704_730.png`)
- Crack: 6-9 thin dark navy-ink lines (dark navy-ink colour, 2-3 px, tapering to 1 px; exact hex not sampled) branching from the impact point, drawn on the land polygon (f718: clipped exactly to the orange/yellow land); the f721 big crack (radius ~90 px) crosses the coast into the ocean slightly. Persist for the whole fight (visible f706-1014: cracks accumulate, seen again f877-883, f919-940, f970); never fade.
- Ring: flat ellipse (aspect ~0.4) thin white ~2 px, alpha ~0.4, starts f706 at ~r 60 px, expands ~50 px/frame, thins and fades by f711 (6 frames); second faint ring f709-710.
- Dust: 2-3 overlapping translucent white-blue ellipses (~28x12 px each) emerge f706 on each side of the feet, travel outward ~20 px/frame while shrinking and fading to dots by f715 (9 frames). Colour near-white with a blue tint, translucent (alpha not measured).
- Territory recolour bloom: coloured disc expanding from a point, clipped to the land polygon (f399 small green disc at hero's feet; f679 yellow disc at peninsula tip spreading ~7 frames; f991-1000 from the kris tip into Borneo).

### 3.8 Impact sparks / rings at clashes
Thin white ring r 40-60 px (clash) to 110-120 px (knockout f988), 1.5-2 px, 3-4 frames, + 6-10 short radial ticks (6-10 px, 1 px) around the contact point, + gold diamond sparks. 8-point white starburst on cartoon hits (f664).

### 3.9 Eyes (hero) - `mal_eyes_hero_440_564.png`, measured eye shapes
| Phase | Frames | Shape (white component w x h px, ink-closed) |
|---|---|---|
| Hook smug | f1-107 | single dome/arc shape beside the flag: 47x32 (area 972) |
| Neutral round | f116-215 | two circles, 33x36 and 33x35 (27 % of ball width 121), area 941/899, centre spacing ~56 px |
| Blink/wide | f117-118 | wide white circles (blur frame f117), then round |
| Stab slits | f409-445 | thin dark slash marks across the flag (cut marks), eyes hidden |
| Lying closed | f440-504 | two black strokes ~50 px long, 3 px thick (no white) |
| Opening | f508 first white sliver (very thin), f511: 16x50 (area 569) and 24x45 (568) vertical lens (ball rotated 90 deg) | |
| Growing | f514-547 | 16-18 x 50-53 and 25-26 x 45-48, area 580 -> 645/629 (+11 %) slowly |
| Upright snap | f550-553 | ball rotates; eyes become horizontal slits 59x23 and 58x19 (f553, area 748/739) |
| Angry lock | f556-565 | 50x31 + 55x24 (845/842), f562 55x26 + 58x24 (827/817); upper lid slanted ~20 deg inward |
| Card | f567-606 | 69x43 + 67x44 (1602/1658) on 227 px ball: wider/taller than f562 (relative height 19 % vs 14 %): eyes snap open further at the card cut. Lids have extra short dash strokes above (frown lines) |
Eye white is pure #FDFCFD with ink outline ~4 px at card scale; flag white is #E0E0E2 (off-white), so eyes are brighter than the flag. No pupils, no mouth. Dutch ">" "<" squeezed eyes f751-766 (thick 6 px strokes, `mal_fight_0727_0846.png`).

### 3.10 Attachment, talk bounce, outline, shading
- Ink: ball outline = 5.5 px of 161 px hook ball (3.4 %), 4.5 px of 121 px rivals ball (3.7 %), 8.5 px of 227 px card ball (3.7 %): constant ~3.5 % of ball diameter, i.e. scales with the ball. Ink colour #120A0E-#120E0C.
- Ground shadow on land: median (162,123,42) under hero on land (241,178,45): black at ~0.33 alpha; flat ellipse, ~0.9 ball width, ~0.2 ball height, detaches and shrinks when the hero levitates (f500-548).
- Cel shading: hard-edged grey crescent on the lower part of the ball: flag white #E0E0E2 -> #929699 (x0.66) on the stripes in the bottom ~25 % of the ball (`mal_cel_shade_f580.png`); reds #B30000 stay ~constant in the crop; no soft gradient.
- Talk bounce: not detected: UK cy during speech f121-215 ranges 198.9-203.5 (std ~1.1 px) = indistinguishable from idle; speaker is shown only by the subtitle position.

---------------------------------------------------------------------------------------------------

## 4. BEAT SYNC (audio `mal.wav`, 22.05 kHz analysis)

Music grid: 129.2 BPM (period 0.4644 s = 13.93 video frames); kick-fit grid offset 0.285 s. Onsets: bass flux peaks <150 Hz (78), 1.5-5 kHz flux peaks (93, snare/clap/voice), broadband onsets (146). Plot: `mal_sync_timeline.png`. Full per-event table: `study/mal_scripts/sync_rows.json`.

### 4.1 Audio structure (measured)
- 0-18.8 s: music + voice (rms 0.03-0.15, no sub-bass drops; bass onsets sparse).
- 17.9-18.8 s: quiet pre-roll (rms 0.03-0.05), then a loud hit at 18.9 s (rms 0.12 -> 0.20) = the title-card cut (f567 = 18.867 s, nearest any-onset 18.889 s, offset -23 ms; on the 129.2 BPM grid -> +6 ms).
- 19.0-20.0 s: card, voice words (rms peak 0.258 at 19.7 s = BOLEH!).
- 20.0-20.4 s: near silence (rms 0.006 at 20.2 s): the hard cut to the fight (f607 = 20.2 s) happens IN the silence, 0.4 s before the drop.
- 20.6 s: BASS DROP (bass band energy 41 -> 440 at 20.5-20.75 s, rms 0.30), whole track becomes loud (0.28-0.31) until 27 s, then 0.22-0.31 until 33.5 s, then drops to 0.13-0.10 for the aftermath (34-39 s).
- The first impact (clash ring f622 = 20.70 s) lands on the drop: bass onset 20.619 (offset +81 ms), broadband 20.666 (offset +34 ms).

### 4.2 Event -> nearest onset (offset in ms = visual time - onset time; positive = visual late). Selected rows (all rows in sync_rows.json)

| Frame (s) | Event | nearest bass (ms) | nearest 1.5-5 kHz (ms) | nearest any (ms) |
|---|---|---|---|---|
| 5 (0.13) | subtitle ONE FOR ME pop | -308 | -99 | +17 (0.116 s) |
| 69 (2.27) | subtitle swap | +142 | +49 | +26 |
| 114 (3.77) | zoom-out peak | +28 (3.738) | -192 | -7 |
| 119 (3.93) | subtitle MALAYSIA! | +195 | -26 | -49 |
| 150 (4.97) | subtitle HUH? | -37 | -37 | -60 |
| 177 (5.87) | subtitle MY COLONY BACK | -20 | +73 | +50 |
| 249 (8.27) | subtitle I HAD IT | +47 | 0 | +24 |
| 264 (8.77) | subtitle BEFORE YOU! | +71 | +187 | +59 |
| 340 (11.3) | punch-in | +561 | +38 | +3 |
| 390 (12.97) | zoom-out snap | -164 | -141 | -141 |
| 396 (13.17) | stab impact | +36 | +59 | +24 |
| 431 (14.33) | dark start | -644 | -609 | -620 (no onset; silence before 14.95) |
| 451 (15.0) | subtitle GET UP | +23 | +58 | +46 |
| 490 (16.3) | subtitle TIGER | +23 | -12 | +46 |
| 555 (18.47) | brightness flash | +820 | +111 | -249 (no onset; quiet pre-roll) |
| 567 (18.87) | cut to card | +1220 (no bass) | -58 | -23 (grid +6) |
| 591 (19.67) | card text swap | -953 | -128 | -1 |
| 607 (20.2) | cut to fight | -419 | -257 | -222 (cut lands in silence, grid -54) |
| 616 (20.5) | dash punch | -119 | +43 | +78 |
| 622 (20.7) | clash ring | +81 | -163 | +34 |
| 706 (23.5) | landing ring + crack | +83 | +59 | +25 |
| 748 (24.9) | ring on NL | +78 | +66 | +31 |
| 804 (26.77) | clash UK | -6 | +52 | +17 |
| 811 (27.0) | ring | +227 | +42 | +7 |
| 846 (28.17) | whip + ring | +36 | +59 | +24 |
| 887 (29.53) | zoom-out punch | +67 | -2 | -37 |
| 962 (32.03) | hat pop | +1 | -68 | -115 |
| 987 (32.87) | ring + UK exits | +68 | +68 | +22 |
| 1015 (33.8) | cut to aftermath | -8 | +50 | +27 |
| 1060 (35.3) | subtitle AND DON'T TOUCH | +6 | +40 | +6 |
| 1118 (37.23) | subtitle CAN I COME BACK | +708 | -162 | -70 |

### 4.3 Summary statistics (n = 50 logged events, event time vs onset; random baseline = 500 random frame-sets)
| Class | median abs offset | within 33 ms | within 50 ms | within 100 ms | random baseline (ms / % / % / %) |
|---|---|---|---|---|---|
| bass onsets | 129 ms | 18 % | 27 % | 45 % | 136 / 13 / 20 / 39 |
| 1.5-5 kHz onsets | 73 ms | 11 % | 27 % | 58 % | 107 / 16 / 24 / 47 |
| any onset | 50 ms | 36 % | 49 % | 71 % | 73 / 24 / 36 / 65 |
"BIG" events only (cuts, rings, punches, flashes; n = 25): signed median bass +67 ms (visual late), 1.5-5 kHz +43 ms, any +7 ms; within 50 ms of ANY onset 48 %.

### 4.4 What locks to what
1. Real lock (<= 1.5 frames, outside chance): the title-card cut (f567: -23 ms to a loud hit, +6 ms to the 129.2 BPM grid), the card text swap (f591: -1 ms to the voice onset at 19.667 s), the fight cut f607 in the pre-drop silence (a deliberate 0.4 s gap), the first clash f622 on the bass drop (+34 ms to the broadband onset, +81 ms to the first bass cycle), the cut to aftermath f1015 (-8 ms bass, +27 any), and most dialogue subtitle pops vs voice/any onsets (median |offset| ~48 ms = 1.5 frames; list: 17, 26, -49, -60, +50, +24, +59, +46, +46, +31, +6 ms).
2. Weak / chance level: camera punches and fight hits vs bass kicks: median |offset| 129 ms for bass, 73 ms for 1.5-5 kHz (random baseline 136 / 107). Fight hits are NOT frame-locked to kicks; they sit within about +-2-3 frames of dense percussion (bass onsets in 20.6-33.5 s are 0.2-0.4 s apart, so any time is near one). Most hits land 1-3 frames LATE (+25..+80 ms) of an onset, i.e. the visual impact trails the sound slightly (median signed +67 ms bass / +43 ms mid).
3. Idle bounce phase-locks the beat: hero hook squash period = 13.4-14 frames = 1 beat, peak 44 ms before the kick grid.
4. Dark fade (f431-441) and flash f554-557 are placed in silent/quiet audio gaps (no onset within 250 ms), i.e. they lock to the ABSENCE of music: dark starts at ~14.3 s right before bass onset 14.98 (GET UP voice, +23 ms with subtitle f451 at 15.0 s).

Instrument map: kick/bass (<150 Hz) = fight hits only after the drop, approximately; snare/clap/voice band (1.5-5 kHz) = subtitle pops and card swap; silence/risers = cuts, darkening and flash.
Not measurable: which exact drum hit belongs to which on-screen impact (music + SFX are mixed in one track, no stems); impact SFX appear as broadband onsets, indistinguishable from percussion at this resolution.

---------------------------------------------------------------------------------------------------

## 5. PALETTE (k-means on real frames, #hex and share)
Ocean slate #4A577C (65 % of f1, 42-60 % elsewhere; #49557A-#4B597E), Malay land yellow #F1B22D / #EFB22F / #EEB22D, Sumatra terracotta #B1645A / #B4655C / #A95F55, lavender (Thailand/Burma) #7A82AB / #8388B2, tan Vietnam #C18E55 / #C48E55, teal Cambodia #769A85 / #6D9888, recolour orange #E3782B / #DD7427 (power-up) / #CD8647, recolour green #2D874A / #2E8347, Borneo blue #334E9B, ink #120A0E / #0F080C / #120E0C, UK hat top grey #33303C-#3B3A47 (not ink), tanjak red #851D26 / #8A2426 with gold #E0A841, durian #909B3D / #64671D / #C7CD6F, flag white #E7E2E4 / #DDDADB, eye white #FDFCFD, flag red #AE0204-#B10205, flag navy #14154F-#020057, dark-phase ocean #1D233A, dark terracotta #462927, card navy #121A3A / #1A2349 / #262F5D.

## 6. EVIDENCE INDEX (study/evidence/)
mal_hook_001_106.png, mal_whip_103_126.png, mal_rivals_214_345.png, mal_pan_334_445.png, mal_stab_386_409.png, mal_eyes_hero_440_564.png, mal_card_548_631.png, mal_card_580_full.png, mal_cel_shade_f580.png, mal_weapons_300.png, mal_fight_0607_0726.png, mal_fight_0727_0846.png, mal_fight_0847_0966.png, mal_fight_0967_1018.png, mal_slash_803_808.png, mal_crack_704_730.png, mal_recolour_674_691.png, mal_hatpop_958_994.png, mal_blur_971_973_647_649_803.png, mal_aftermath.png, mal_end_1172_1183.png, mal_sync_timeline.png.
