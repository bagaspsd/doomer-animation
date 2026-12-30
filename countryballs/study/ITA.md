# ITALY Vioball reference: deep frame study (Phase 1)

Source: `assets/references/ita/%04d.png` (576x576, 30 fps, 1183 frames, frame n = (n-1)/30 s), audio `assets/references/ita.wav`.
Everything below was measured on those pixels or read off the evidence images in `study/evidence/ita_*.png` (frame number is burned into every tile, grid overlays are every 10 % of the 576 px canvas, numbered 1-9).
Scripts: `study/ita_an.py` (per-frame diff/brightness -> `study/ita_frames.json`), `study/ita_hero.py` (flag-green tracker -> `study/ita_hero_green.json`), `study/ita_env.py` (cumulative camera envelope -> `study/ita_env.json`), `study/ita_strip.py` (labelled filmstrips), `study/cam.py` + `study/cam_ita.json` (ORB camera affine per frame), `study/audio_sync.py`.

Conventions: positions are normalised (x,y) of 576x576 (0..1, y down). Diameters are in px at 576 (multiply by 1080/576 = 1.875 for a 1080 canvas). "d" = mean absolute grey difference to the previous frame (0..255). Positions marked "~" were read off the grid overlays (+-0.03); positions marked "meas" were computed from pixels. A 30 fps clip converts to 60 fps by doubling: 1 source frame = 2 frames at 60 fps = 33.3 ms.

What could NOT be measured exactly (and why): (a) rival ball centres/diameters are not auto-trackable (no unique flag colour vs map colours, hats overlap), so rival positions are grid readings; (b) the hero ball diameter is only auto-measured when its outline is not merged with pizza/other balls (f75-f211, f361-f391); (c) exact subtitle on/off frames were detected with a white-glyph component counter (`study/evidence` text spans below, +-3 frames; spans broken by occlusion are filled from the filmstrips); (d) the clip has no native 60 fps information, so "hit-stop" can only be measured at 30 fps granularity.

---
## 1. Second-by-second timeline (39.43 s)

### 1.0 Global look (measured)
| item | value | evidence |
|---|---|---|
| ocean | #49567A (also #4A5779, #48577B) | k-means f45, f400, f614 |
| land fills (pastel, flat, no gradient) | sage #8A9768, teal #639480/#64917F, terracotta/orange #C78650/#CB8D4E, lavender #968CAF/#9B8FAB, olive #7D9576, blue-grey #7E8BA3 | k-means f45/f400/f445 |
| hero homeland, normal | green #519255 (Italy peninsula, until ~f485) | f45, f400, f445 |
| hero homeland after takeover | gold #E4A523 / #E5AA2C (f495 onwards, f614 #DC992E) | f495, f614, f700 |
| ceded/"stolen" North Italy | pale white-lavender #DCDDE2 (f440), then blue #466ED0 patch (f475+) | f445, f475 |
| flag green / white / red (hero) | #016C3A, #F7F7F7 (shade band #E2E0E1 to #DFDFDF, cel-band bottom of ball), red #9E301F-ish | f61 crop |
| black ink | #0E0B0C-#160E0B | f400, f510 |
| ball outline | 6-8 px at 576 (vertical runs f121: 7 px top, f151: 7 px, f301: 6 px; bottom 10-14 px because outline merges with the ground-shadow) = 4.3-5 % of ball diameter, ~1.1-1.3 % of canvas width (=~12 px at 1080) | `ita_crop_hero_outline.png` |
| eye outline | ~3 px at 576 (f157 crop: ~half the ball outline) | `ita_crop_slash_f157_f172.png` |
| coast/border ink line | 1-2 px dark line (lum ~43), hand-inked, no jaggies but small natural wiggles; Croatian coast is detailed (islands as 1-3 px specks) | f157 crop, f612 crop in `ita_eyes_states.png` |
| ground shadow | flat dark ellipse under each ball; ocean (74,90,128) -> shadow (53,65,98) = x0.72 = 28 % black at f61 | f61 column x=240 |
| ball diameter (hero) | 137-153 px (= 24-27 % of canvas width; outline bbox f101 153x150, f121 152x151, f181 142x144, f211 137x136; scales with camera zoom) | `ita_hero_green.json` + outline bbox |
| subtitles | white condensed bold sans (Bebas/Oswald-like) with thick black outline (~5 px); cap height 26-34 px (4.5-6 % of canvas), baseline in top 15-23 % of the frame, one-to-three words per card, karaoke style (each new word replaces the last) | f105/f300/f540 measurements |
| watermark | VIOBALL bottom-centre y~0.95, white ~60 % opacity (do not copy) | all |

### 1.1 Timeline table
(All times from frame numbers; "d" spikes = hard visual changes.)

| t (s) | frames | on screen / events |
|---|---|---|
| 0.00 | f1 | Ghost/dissolve frame: two copies of the hero at different zoom blended (f1 vs f2 d=14), looks like a loop cross-fade / frame blend. f2 onwards is a clean shot (`ita_ev_f1_f6_loop.png`). |
| 0.03-2.6 | f2-f80 | HOOK: Italy at hero position meas ~(0.40-0.46, 0.60-0.64) with a pizza (yellow disc ~120x40 px) resting/bouncing on its head (pizza starts at y~0.27 f2, lands on the head f45, blurred drop f30). Eyes = "happy dome" eyes (flat-bottom half-domes, ^ ^). YouTube-style comment card ("Italy plss") slides in from the top f8, stays to f80, slides out f80-f83. Camera static (pan 0.2 px/f), slow zoom drift 0-1 %. |
| 2.47-2.73 | f75-f83 | Eyes pop to open circles (round white, outline 3 px) with subtitle "EH?" f75-f80. Camera zooms out -12 % over sec 2 (cumulative), small pan (-38,+11) px. |
| 2.80-3.1 | f85-f98 | RIVAL 1 ENTRANCE (Austria: green alpine hat with feather, red-white-red flag, angry slit eyes, sword with red pommel and a pizza skewered on it): falls from the top-right as a vertical motion-blurred streak (f85-f86, red/white/orange smear at x~0.9, y 0-0.35), lands f87 at ~(0.88,0.66) with a small white dust ellipse (f87-f93). Hero shoved left: stretched flight f88-f93 (stripe bbox 59x131 vs rest 58x112 = +17 % height), squash landing f94-f96 (70x96: height x0.85, width x1.2), recovers by f100 (64x107). Hero lands ~(0.20,0.58). Subtitle "ITALY!" f91-f110. |
| 3.3-4.5 | f100-f135 | Standoff: hero ~(0.19,0.58) open-circle eyes, Austria ~(0.78,0.66). "I WANT" f120-f131; "VENICE BACK." f137-f162. Camera drift +5 %/-5 %, ~0.7-1.8 px/f. |
| 4.47-4.8 | f135-f146 | Austria tosses the pizza up (blur f135) and thrusts the sword horizontally at the hero (f140-f146 sword reaches to x~0.32), pizza drops flat to the ground ~(0.47,0.80) f146-f150 with impact ring (thin white ellipse on the ground, f146). Camera punch d=24 at f143. |
| 5.13-5.3 | f155-f162 | Austria swings: thin pale curved long arc to the left of the hero (f157, d=22), sword over the pizza, small spark ticks (f160). |
| 5.5-5.8 | f166-f176 | Both bored: half-lid flat-top eyes (— —) f166-f170. RIVAL 2 ENTRANCE (Napoleon: black bicorne with gold trim and cockade, French flag): dives from the top centre, blurred (f169-f170 at y<0.2), hits Austria f171 (d=29): white thin circular shock arc r~60 px + 5-6 short radial ticks, Austria squashed/blurred f173; Napoleon at ~(0.56,0.40), Austria at ~(0.75,0.52). "BACK?" f175-f195. |
| 6.0-7.4 | f180-f225 | Napoleon vs Austria sword duel (arcs f185, f205). "I GAVE YOU" f199-f210; "VENICE!" f215-f243; hero static left (~0.20,0.62) with round eyes, pizza static ~(0.47,0.80) on its slice. Camera drifts +/-3..7 px/f, zoom -7 %. |
| 7.5-8.2 | f226-f245 | RIVAL 3 ENTRANCE (Spain: Spanish morion/conquistador helmet with brim, yellow-red flag, sword with red pommel): flies in horizontally from the left edge as a motion-blurred streak (f226-f231), slams the hero f229, hero crushed flat under Spain f236-f238 (eyes '> <'), then hero thrown up-left f239-f245 while Spain's helmet pops off spinning (f241-f244). d spikes 25 at f236. |
| 8.1-10.5 | f246-f315 | Four-way squabble at left/centre: hero ~(0.15-0.25,0.65), Spain (0.25,0.35), Napoleon (0.42,0.30), Austria (0.75,0.55); subtitles "AND I HAD" f252-f264, "NAPLES" f270-f284, "FOR TWO HUNDRED" f286-f310, "YEARS!" f320-f334. Pizza splits into 3 slices from f300 (pizza now 3-wedge). Sword exchanges with thin arcs (f270, f285, f310, f340). Hero eyes progress: open > bored lidded (f320) > "angry slit" (f330-f360). |
| 11.3-11.7 | f340-f350 | Camera whip d=28 (f341); hero hit and spun blurred with ring arc (f340); "MY COUNTRY" f340-f356. |
| 12.0-13.0 | f360-f395 | "IS NOT" f360-f372, "A PIZZA!" f380-f395; hero raised in the air at f370 (flag wave, eyes round). |
| 13.3-14.0 | f400-f415 | CONVERGENCE HIT: Spain (left), Napoleon (top), Austria (right) all rush hero (f404-f409 motion blur on all three), IMPACT FRAME f410 (d=33, zoom +5.7 %/f): hero turns light green with a white starburst/radial sparks, two translucent white ring arcs (r~110 and ~70 px) and a wide semi-transparent white smear arc. Hero knocked up and rotated (f413-f418) to lie 90 degrees on its side. |
| 14.3-17.2 | f433-f515 | Hero lies rotated 90 deg on its side, eyes = black "V" and mirrored "Lambda" strokes (squeezed shut), blue/white North Italy region appears (f440, ceded). Rivals take pizza slices: "ONE FOR ME." f433-f486 (Napoleon, top right), "AND ONE" f488-f505, "FOR ME." f505-f527. Italy peninsula green > gold #E4A523 from f485 (first gold dot f490 near the hero, spreads over the whole peninsula, Sicily and Sardinia by f505). Camera almost still f450-f470 (pan 0.2 px/f), slow zoom. |
| 17.23 | f518 | One exact duplicate frame (d=0.4) = 1-frame stall right before the darkening. |
| 17.3-17.7 | f519-f530 | POWER-UP DARKENING: mean grey 115 > 52 over 11 frames with a smooth ease-in-out (115,113,108,104,98,91,83,75,67,62,55,51,52). Solve of (in,out) colour pairs: overlay ~ rgb(0,2,12) at alpha ~0.62 (every colour x~0.38; ocean #49587E > #1C2337, terracotta #C78650 > #4C3124). Hero homeland is NOT spared (gold goes dark too). Subtitle "GET UP, ITALY." f530-f560. |
| 17.7-20.2 | f530-f606 | Dark hold. Hero (stands up, still rotated 90 deg then upright) eyes: single vertical white lens + small lower lens f585-f606 (rotated slits), static: d=0.2-1.2 for f598-f606 = a 9-frame (0.3 s) near-freeze, d=0.2 at f605-f606. "YOU WERE" ~f565-f580, "THE ROMAN EMPIRE." f563-f610. |
| 20.2-20.4 | f607-f614 | Release: the hero spins upright with motion blur (f608), eyes flip to half-open slits with thin eyelid tick lines (f610), then sharp angry slits (inner end down, 2 tiny brow ticks, f612). Brightness: 55,55,61,83,107,118 for f610-f614 (4 frames, ease-out), end value 118 = 3 above pre-darkening (slightly brighter, more saturated colours: gold #E4A523 > #DC992E). d=29 at f612. |
| 20.5-20.77 | f616-f624 | Roman helmet (gold, red crest, plume) drops from above onto the hero f618 > f620 (squash on landing), hero eyes are slits; sword appears at its side f623; a dark-green circular iris/vignette closes around the hero f624 (disc r~85 px), brightness 109 at f624. |
| 20.80-22.07 | f625-f662 | TITLE CARD (38 frames = 1.27 s): hard cut (d=72). Dark green (#1B4A3A-ish, k-means #264D41/#264F41) full-frame radial speed-line background (see 1.2). "VIVA" f626-f633 then "L'ITALIA!" f634-f662 at top centre. Hero big, centred (~0.50,0.60, diameter ~330 px) with Roman helmet, red scutum shield with gold lightning-bolt/sun emblem at left, gladius at right, angry slit eyes. |
| 22.07 | f663 | Hard cut (d=77) back to the map. First 7 frames f664-f670 camera is locked (pan 0.0-0.4 px/f); hero (helmeted) at ~(0.52,0.58); Napoleon top-left (0.20,0.15), Spain left (0.20,0.55), Austria right (0.62,0.55) on screen as small as 80-120 px. |
| 22.37-22.5 | f671-f676 | PUSH-IN: per-frame scale 1.061, 1.108, 1.100, 1.078, 1.058, 1.039 = cumulative 1.53x in 6 frames (0.2 s), pan (-18,-14),(-32,-25)... (camera moves to the hero). Rivals fly in from the screen edges as blurred streaks (Spain left, Austria right, Napoleon top). |
| 22.53 | f677 | FIGHT HIT 1 (d=40.7, scale x1.089): all three rivals dogpile the hero, swords crossed above its head; concentric ground-plane ellipses (white thin rings r~90 px, f678-f680) + 4 white ticks; dust ellipses either side of the hero. |
| 22.8-23.0 | f684-f692 | Ground cracks appear under the hero (thin dark navy lines radiating over the sea/land, f684+ visible in f695-f745). f692 (d=37): hero explodes outwards, rivals flung upward; Spain helmet pops spinning (f694-f700). |
| 23.5-24.5 | f705-f735 | Hero vs Spain 1v1 on a cracked ground; Spain unfurls a red cape (matador): f715 cape open, f725 hero charges (blurred), "¡OLÉ!" f729-f754. |
| 25.0-26.0 | f748-f783 | Hero hits Spain through the cape; cape spins off as a big red blur (f765-f772); camera punch f762 (28 px/f). Spain launched left. |
| 26.0-27.5 | f783-f830 | Hero vs Austria: Austria hit, eyes squeezed '> <' (f800), Spain falls in the Tyrrhenian sea: big white splash + droplets + two concentric ripple rings (f806-f815, bottom-left corner). Camera pan +121 px in 1 s. |
| 28.3 | f850 | Hero hits Austria; large blurred orange/red smear at top (hero spinning, f850), hero launched. Camera zoom -20 % in sec 28 (pan +173 px down). |
| 28.6-29.5 | f860-f890 | f860 hero impact on Austria (white starburst, ring arc) d=20; f870 Napoleon wheels in a gold cannon from the left edge; Austria knocked flat '> <' on the ground (upper right). |
| 29.5-30.1 | f880-f902 | Hero (helmet+shield) vs cannon: f896-f902 muzzle flash then white smoke puffs (clusters of 3-6 overlapping flat white circles r 10-25 px) and a black cannonball flying left (f920). Hero shield pops off spinning (f910, d=22), hero spins with blur. |
| 30.3-33.0 | f905-f990 | Hero recovers, sword duel with Napoleon (f960-f975: ring arc r~110 px, sword clash), hero spin-attack with blur (f980-f990), hero lands on the cannon barrel (f1000), camera punch d=32 at f1001 (zoom -32 % in sec 33). |
| 33.3-34.27 | f1005-f1028 | Cannon and hero flung (f1010 blur), wide pullback: scale 0.975-0.998 per frame easing out over 16 frames (cumulative ~ -20 %). Napoleon tiny at the bottom, Spain in the water with ripple rings, Austria lying on the ground upper right. |
| 34.27 | f1029 | HARD CUT (d=41, ORB inliers 44) to the AFTERMATH TABLEAU: camera static (pan <0.5 px/f for f1030-f1062). Hero at left meas ~(0.15,0.55) with bored lidded eyes; Austria, Napoleon, Spain bandaged (plasters on faces, eyes closed '> <' / half-closed) in a row at right bottom (~0.55-0.9, 0.55-0.65); pizza slices (3-wedge fragments) scattered between. Subtitle "SORRY, ITALY..." f1031-f1056. |
| 35.3-36.0 | f1057-f1085 | "AND DON'T TOUCH" f1057-f1075, "MY PIZZA." f1078-f1095; rivals leave to the right (f1090 blur), Napoleon remains, camera zooms in (+25 % in sec 36, pan -57 px). |
| 36.6-37.5 | f1098-f1126 | Hero left (~0.2,0.45, large), Napoleon right (~0.75,0.45, large), pizza slice between them on Napoleon's side. "ONE FOR ME." f1098-f1126. Hero eyes open round f1110 (surprise), then lidded. |
| 37.5-37.73 | f1127-f1132 | "NO." f1128-f1132: hero turns angry slits, Napoleon angry; swords cross f1127-f1131 with ring arcs (d=21 at f1127, f1131); a pizza slice flies at top-left. |
| 37.73-39.43 | f1133-f1183 | B&W SPLIT-SCREEN OUTRO (1.67 s = 50 frames, not 3 s), see 1.3. |

### 1.2 Title card (f625-f662) measured
* Hard cut in (d=72) at f625, hard cut out at f663 (d=77); 38 frames = 1.27 s (the brief said 1 s: it is 1.27 s).
* Preceded by the iris/vignette at f624 (dark green disc r~85 px closing on the hero on the map).
* Background: dark green (k-means #264D41/#264F41 family; mean sat 170/255, mean grey 57) with a radial burst of thin lighter-green rays converging on the hero (ray count/animation NOT measured exactly). Rays are static or very slowly zooming (card diff f640-f660 d small: grey mean 57-58 stable). Details of the rays' count are a read from f626/f640/f660 in `ita_ev_eyes_powerup_f590_626.png` (low-res), not an exact count.
* Hero: Roman helmet (gold, red crest, 3 rows of studs), red scutum shield with gold sun/lightning emblem at left, gladius at right with green pommel; eyes angry slits; zooms in from smaller (f625 hero ~230 px) to bigger (f640 ~330 px): it slow-scales ~+40 % across the card.
* Text: "VIVA" f626-f633 (small, top centre, cap height ~26 px) then "L'ITALIA!" f634-f662 (cap height 33-34 px) at y=85-86 px (15 % from the top), white with thick black outline, the same subtitle style as elsewhere.

### 1.3 Final B&W split-screen outro (f1133-f1183), all measured
* Start: f1131 is still colour (sat 81, grey 100); f1132 sat 63 grey 87 (first darkening frame, divider already 144 px tall); f1133 sat 61 grey 74. So the cut is 3 frames: darken/desaturate + divider growth. Steady state from f1135: grey 75, sat 66 (NOT zero: the map is a warm mauve duotone, mean RGB of the map area (81,64,72); k-means #412F37/#503E46/#5E4D54; the balls are neutral greys with hero flag stripes grey/white/grey, Napoleon hat black).
* Divider: white vertical line, x=285-290 => width ~5-6 px at 576 (~10 px at 1080), centred at x~287 (0.498 of the width). It grows from the bottom upward: height 144 (f1132), 273 (f1133), 321 (f1134), 397 (f1135), 484 (f1137), 508 (f1140), full ~557 (y 13-570) after ~f1141: roughly 130 px/frame decelerating, ~9 frames.
* Layout: LEFT half = hero ball (grey) at ~(0.18-0.40, 0.72) large (width ~205 px), RIGHT half = Napoleon (black bicorne hat) ~(0.62-0.99, 0.70), swords crossing over the divider (X shape at the divider top of the balls). Small pizza fragments at the left edge and right edge. Map desaturated behind, borders dark.
* SUBSCRIBE: bottom left, bbox x 28-254 (226 px wide), y 473-519 (46 px tall) at 576; bold italic brush/graffiti display font, white fill with thick black outline (~4 px), slanted ~10 deg. Appears fading in f1134 (semi-transparent grey) and full by f1140.
* LIKE + thumbs-up: bottom right, text bbox x~352-440 + thumbs-up icon in a black disc: combined bbox x 352-528, y 468-525; the disc is diameter ~52 px, black fill, white thumb with black outline. "LIKE" same italic font, smaller (about the cap height of SUBSCRIBE x0.9).
* Motion after f1141: all stays; mean d 2.6 (max 4.1): only small idle bobbing of the balls/swords (breathing), no camera move (pan < 1 px/f). Last frame f1183 is identical in layout to f1160; no fade-out, no loop blend visible (f1 vs f1183 mean abs diff 68, so the video does not loop seamlessly). Outro duration 1.67 s.

(evidence: `ita_t35_39.png`, `ita_ev_f1_f6_loop.png` last tile)

---
## 2. Coherent staging: one regional map view? (VERDICT: yes for the fight, with 5 hard cuts)
Method: composed the ORB per-frame affines (`cam_ita.json`) to express each fight frame's viewport in the f664 frame coordinates (`study/ita_env.py`), drawn in `ita_staging_envelope.png` (white = f664 viewport, coloured = every 10th frame).

* Fight f664-f1028: the viewport centre stays within x 91-288 / y 218-286 of the 576x480 f664 view; the union of all viewports spans x -104..577, y -14..480 (i.e. never more than 18 % of a screen width beyond the f664 view on the left, and 0 beyond on the other sides). Typical viewport width during the fight = 317-413 px of the 576 px f664 view (zoom 1.4-1.8x relative to f664). So the battle is staged on ONE map (Alps + Italy + Central Europe) with a camera that pushes in and pans inside the first wide shot; balls are NOT teleported between islands. Italy peninsula stays visible in the lower middle in every frame of the fight (check f700, f770, f830, f900, f1000 in the filmstrips).
* Pre-fight f2-f520: same regional map (Italy bottom, Switzerland/Austria/Bohemia/Balkans around); cumulative zoom between -12 % and +11 % per second; geography drifts by <= 70 px in 1 s. Visible geography per second: f2-f90 Italy peninsula + Corsica/Sardinia + Balkans + Alps, f90-f400 slowly pans up-right to Central Europe (Czechia upper right), f400-f520 pushes onto Italy peninsula (Adriatic left).
* Camera follows knocked-back balls: pan peaks of 16-18 px/frame at f157, f339 (reaction to a hit), 28-38 px/f at f762-f783 (Spain knocked left), 39-45 px/f at f850/f1001; the camera usually lags the ball by 1-3 frames, zoom +- 3-5 %/frame on impacts.
* Hard cuts (ORB inliers < 40 or d > 40): f625 (map to title card), f663 (card to map; scale 0.415 jump), f1029 (fight to aftermath tableau, inliers 44, translation 630x425 px), f1133 (to B&W outro), plus f2 (loop dissolve frame). Everything else is a continuous camera: low-inlier frames in the fight (f692, f779, f822, f846, f849 inliers < 80) are impact frames where the whole frame is smeared, not cuts.
* Smooth moves worth copying: (1) f664-f670 locked wide, then f671-f676 1.53x push-in over 6 frames (ease-out), then f677 +9 % impact punch; (2) f1013-f1028 16-frame ease-out zoom-out (per-frame scale 0.975 > 0.998) before the cut.

Per-second camera table (cumulative zoom, pan sum px, mean |pan| px/f, max speed @frame):
| sec | zoom | pan(x,y) | mean px/f | max px/f @f |
|---|---|---|---|---|
| 0 | +0 % | (-1,0) | 0.2 | 2@17 |
| 1 | +1 % | (-5,4) | 0.9 | 9@51 |
| 2 | -12 % | (-38,11) | 1.7 | 12@87 |
| 3 | -3 % | (-17,-1) | 0.7 | 3@91 |
| 4 | +5 % | (-19,-31) | 1.8 | 12@143 |
| 5 | -5 % | (-1,54) | 4.2 | 16@157 |
| 6 | -3 % | (-4,24) | 4.6 | 12@195 |
| 7 | -7 % | (67,17) | 3.9 | 10@232 |
| 8 | +2 % | (-28,4) | 1.9 | 15@270 |
| 9 | +7 % | (-34,-21) | 2.3 | 9@298 |
| 10 | +5 % | (-14,-29) | 1.6 | 12@312 |
| 11 | -7 % | (20,17) | 2.6 | 18@339 |
| 12 | +3 % | (-4,-15) | 1.8 | 12@375 |
| 13 | +11 % | (50,-36) | 3.7 | 15@410 |
| 14 | +6 % | (-15,-24) | 1.1 | 10@433 |
| 15 | 0 | (-1,1) | 0.2 | 0@464 |
| 16 | +9 % | (-24,-27) | 1.3 | 7@507 |
| 17-19 | +5/+1/0 % | small | <1 | 4 |
| 20 | +31 % | (-123,62) | 5.3 | 87@625 (cut) |
| 21 | +2 % | 0 | 2.1 | 14@632 |
| 22 | -32 % | (161,21) | 18.9 | 325@663 (cut) |
| 23 | -5 % | (78,-23) | 4.8 | 14@692 |
| 24 | +7 % | (50,-52) | 6.0 | 18@748 |
| 25 | 0 | (-38,-60) | 5.8 | 28@762 |
| 26 | +6 % | (-116,27) | 9.2 | 38@783 |
| 27 | +1 % | (121,-26) | 6.3 | 15@819 |
| 28 | -20 % | (22,173) | 14.4 | 39@850 |
| 29 | +14 % | (74,-72) | 3.9 | 13@873 |
| 30 | -16 % | (-35,36) | 10.1 | 26@902 |
| 31 | +13 % | (-67,-34) | 3.9 | 35@959 |
| 32 | +13 % | (165,19) | 11.9 | 24@975 |
| 33 | -32 % | (46,37) | 6.2 | 45@1001 |
| 34 | -9 % | cut | 25.9 | 760@1029 (cut) |
| 35 | +1 % | 0 | 0.3 | 1@1062 (locked) |
| 36 | +25 % | (-57,2) | 2.1 | 8@1093 |
| 37-39 | 0..+3 % | ~0 | 1.4-2.3 | 15@1127 |

Hero ball position (meas, from the outline bbox / stripe tracker): f91 (0.245,0.495) in flight; f101 (0.20,0.58); f121 (0.20,0.57); f181 (0.20,0.63); f211 (0.20,0.64); f75 (0.43,0.63). Rival positions in 1.1 are grid readings.

---
## 3. Animation measurements
### 3.1 Squash and stretch (measured with the flag-green stripe bbox, f84-f100 and f404-f420)
| moment | frames | measured | ratio |
|---|---|---|---|
| rest | f61 | stripe 58x112 | h/w 1.93 |
| run-up/turn | f84-f87 | 41x115 (ball turned) | - |
| flight (stretch) | f88-f93 | 58-59 x 131-127 | height x1.17 vs rest, width x1.0 |
| landing (squash) | f94-f96 | 63-70 x 117-96 | height x0.86, width x1.2 (3 frames) |
| recover | f97-f100 | 68x100 > 64x107 | back to ~x0.95 in 4 frames, rest by ~f106 |
| hit by convergence | f410 | 36x65 (impact frame flashes) then 62x99, 66x91, 77x78, 92x86, 105x78 (ball rotating to its side) | ball rotates 90 deg over 9 frames, aspect w/h goes 0.55 > 1.35 |
Squash and stretch is therefore a moderate 15-20 % (not "extreme"); volume is kept (x0.86 height with x1.2 width).

### 3.2 Hit-stop
* Exact duplicate frames in the whole clip: f1 only (f1 vs f2 is a dissolve) and f518 (d=0.4, 1 frame, before darkening); near-duplicate holds f598-f606 (d 0.2-1.2, 9 frames of the dark hold = 0.3 s freeze before the spin-up) and f603-f606 d <= 0.5.
* Real combat hits have NO freeze frames: they are 1-frame impact flashes (d 29-41 at f171, f236, f410, f677, f692, f1127) followed by a decaying jolt (d at f677..f686: 40.7, 26, 13.8, 29, 11, 8.5, 5.5, 4.9, 26.7, 12.8 = the decay shows 8-10 frames of settling with small camera zoom bounces). Convert to 60 fps: impact flash = 2 frames, settle = ~16-20 frames. So the polish comes from the impact-flash frame + camera scale punch (+6-11 %) + ring/tick effects, not from a freeze. A hit-stop of 2 frames at 60 fps is acceptable in our engine only if it is also coupled with a visual flash; the reference does not show one.

### 3.3 Anticipation
* Austria's sword thrust (f135-f146): pizza toss up (f135) then thrust at f140-f143: 3 frames of pull-back, then d=24 at f143.
* Hero jump (f84-f94): turns (width 41 vs 58) for 4 frames, then stretches.
* Spain's entrance (f226-f231): horizontal blurred streak (3 frames) before contact, contact at f229.
* Hero "power-up": ball tilts sideways (f607-f608 spin) before the slit eyes, rotation f608 blurred; the card is entered with a closing iris (f624).

### 3.4 Slash arcs and weapon look (crops `ita_crop_slash_f157_f172.png`, `ita_crop_impact_f410_f680.png`)
* Arcs are thin pale circular arcs concentric around the victim/impact point: line thickness ~1-2 px at 576 (3x crop: ~3-5 px), colour very light blue-white (~ #E8F0F8) at roughly 60-80 % opacity, radius 55-70 px for small hits (f172), ~70 and ~110 px double rings on big hits (f410, f960-f975), sweep ~150-200 degrees, lifetime 3-4 frames (f171-f174 visible).
* They are accompanied by 4-8 short radial ticks (white, ~10-18 px long, 1-2 px thick) around the contact point and, on strong hits, one wide translucent white smear band (~10-15 px wide, 50 % opacity; f410 crop) following the weapon path. No triangle cones anywhere.
* Weapons: slim sabre/gladius blade, light grey (#C8CCD2) with a darker lower edge and white highlight line, black outline ~2-2.5 px (thinner than the ball outline), blade length ~ 0.55-0.65 of ball diameter, with a round hand/guard bead (red #C8202A outline-black ball ~ 14 px diameter, Austria/Spain/Hero; blue #2A4CC0 for Napoleon) at the hilt, so the "hand" is a separate coloured bead attached 5-10 px outside the ball edge (f176, f680 crops). The sword is drawn on the near side, overlapping the ball.
* Hat attachment: hats sit on the ball top, brim overlapping the ball outline, ball outline continues underneath; shield (Roman scutum) held at the hero's front-left, overlapping the ball by ~25 %.

### 3.5 Dash / motion blur
Flying balls become horizontally/vertically stretched, soft smears (f85-f86 Austria drop: vertical streak ~20 px wide x 90 px tall, colour mixed red/white/orange; f230-f233 Spain: horizontal streak with ghost of the helmet; f409 triple blur; f850 hero spin smear). 1-3 frames only. No separate afterimage trail, just a blurred copy of the sprite (2-4 frame-blend look) with ~50 % opacity echo along the motion direction.

### 3.6 Ground cracks, water splash, dust
* Cracks (f684-f745, crops `ita_crop_crack_water_f700_f808.png`): 5-7 thin jagged dark-navy (~#1E2640, darker than the sea) lines radiating from beneath the hero, 2-3 px wide, length 30-80 px, drawn flat on the ground plane (foreshortened toward the viewer) and they cross sea and land alike (they are NOT clipped to the land polygon in this reference; in f700 they sit mostly on the sea by Corsica/Tuscany). They persist from f684 to at least f780 (3 s) and slowly vanish before f830.
* Dust: small flat white/blue-white ellipses (~25x10 px) on both sides of the ball base at landing/impact (f87-f93, f700).
* Water splash (f806-f815): large white splash crown with 6-10 droplets and 2-3 concentric ripple ellipses (thin white, 1.5 px) around where Spain falls in; the helmet floats with ripple rings (f1010-f1028).
* Smoke (cannon, f896-f960): clusters of 3-6 overlapping flat white circles (r 10-25 px), light grey inner circle, 100 % opaque cartoon puffs that grow and fade in ~10 frames, drift upward.
* Ground-plane ring ripples (f678-f680): thin white ellipses r~90 px (flattened 3:1) at the feet.

### 3.7 Hat pop, shield pop
Spain's helmet pops off on hits: f241-f244 (flies up/left spinning, motion-blurred), f694-f700 (spins up-left), Napoleon's hat stays on until the cannon section; hero's shield flies off f910 with a smoke puff. Hat leaves the head along the hit direction with ~2 full rotations over ~8 frames, and the head underneath is drawn correctly without any overlap artefact (hat is a separate sprite).

### 3.8 Eyes (crop sheet `ita_eyes_states.png`)
| state | frames | look |
|---|---|---|
| happy dome | f2-f60 | two flat-bottomed half-ellipses (^ ^ / "sleepy dome") white with 3 px outline |
| open round | f75-f135, f176-f225 | two white circles, 3 px outline, no pupils |
| bored lidded | f166-f170, f320, f1060 | half-circle with flat top edge (eyelid line) - "— —" |
| angry slit | Austria all, hero f330-f360, f612 on | narrow lens with the inner end lowered, 1-2 brow tick lines above |
| squeezed shut > < | f239-f244, f800, f870 | black thick chevrons |
| rotated V / Lambda | f416-f545 | hero lying on its side: thick black V and Lambda strokes |
| vertical slit | f585-f606 | tall narrow white lens + small lower lens (the same face rotated 90 deg) |
| angry slits sharp | f610-f662 | wide flat lens, upper edge slanted, with eyelid ticks; this is the "determined" face of the card |
Transitions are single-frame swaps (no tweened morph); only the head spin (f608) uses blur.

### 3.9 Pizza prop
Pizza = yellow-orange ellipse (~120x38 px, brown crust ring, red pepperoni discs, green flecks), drawn with the same black outline (~3 px). Falls from above (f2-f45), flattens with squash on the head, tossed by Austria (f135 blurred), lands flat on the ground at (0.47,0.80) with a thin impact ring, splits into 3 wedges from f300, wedges are taken one by one by rivals (f440-f520) and scattered at the end. Wedges are triangular slices with a crust arc.

### 3.10 Napoleon hat / cannon recoil
Napoleon's hat: black bicorne with gold trim and a red-white-blue cockade; it stays rigid (no squash). Cannon: gold/bronze barrel, 12-spoke wooden wheel with black outline; the muzzle flash is a yellow-orange burst (seen in the f896-f902 range), smoke follows; recoil displacement was NOT measured (cannon recoil frames not isolated); Napoleon is behind it with a blue pompom.

---
## 4. Beat sync (assets/references/ita.wav)
* Tempo 129.2 BPM (beat period 464 ms). Bass onsets (<150 Hz): 101 peaks, 2.6/s; all onsets 4.3/s (`study/onsets_ita.npy`, `pk_bass_ita.npy`, `pk_mid_ita.npy`).
* The music is a continuous groove: rms 0.06-0.10 for t<22 s, then 0.14-0.26 after the drop. Silence gap f21.88-22.16 s (rms 0.00-0.01 for 0.28 s), full music resumes 22.20, big bass hit at 22.48.
| visual event | f | t (s) | nearest bass offset (ms) | nearest any onset (ms) |
|---|---|---|---|---|
| pizza drop blur | 30 | 0.97 | -15 | -26 |
| Austria lands | 87 | 2.87 | -80 | -57 |
| Austria thrust | 143 | 4.73 | -78 | -43 |
| arc slash vs hero | 157 | 5.20 | -34 | -103 |
| Napoleon hits Austria | 171 | 5.67 | -71 | -36 |
| Spain hits hero | 229 | 7.60 | +155 | -30 |
| hero flips | 236 | 7.83 | -78 | -31 |
| clash | 270 | 8.97 | +182 | +31 |
| hit | 285 | 9.47 | +193 | +19 |
| hit | 298 | 9.90 | -43 | -43 |
| hit | 312 | 10.37 | -80 | -57 |
| hit | 341 | 11.33 | -130 | +68 |
| hit | 375 | 12.47 | -125 | -56 |
| convergence impact frame | 410 | 13.63 | -50 | -38 |
| 1-frame stall | 518 | 17.23 | -39 | -4 |
| darkening start | 521 | 17.33 | -139 | -104 |
| dark hold ends (spin) | 607 | 20.20 | +350 | -359 |
| brightness return | 612 | 20.37 | +183 | +195 |
| helmet drop | 618 | 20.57 | -17 | -5 |
| iris close | 624 | 20.77 | -43 | -20 |
| title-card cut-in | 625 | 20.80 | -76 | -53 (rms 0.05 > 0.17 at 20.88) |
| title-card cut-out | 663 | 22.07 | +410 | +108 (inside the 0.28 s silence gap) |
| fight hit 1 | 677 | 22.53 | -56 | -22 |
| fight hit 2 | 692 | 23.03 | -92 | -57 |
| hits | 748 / 762 / 783 / 819 | 24.90 / 25.37 / 26.07 / 27.27 | -31 / -45 / -84 / -111 | -43 / -34 / +149 / -76 |
| hits | 850 / 860 / 902 | 28.30 / 28.63 / 30.03 | +5 / -61 / -56 | -157 / -38 / -45 |
| hits | 959 / 976 / 985 / 1001 | 31.93 / 32.50 / 32.80 / 33.33 | -87 / -4 / +33 / -94 | -52 / +89 / +21 / -36 |
| hard cut to aftermath | 1029 | 34.27 | +87 | -40 |
| first subtitle after cut ("SORRY") | 1031 | 34.33 | +21 | +79 |
| outro cut | 1133 | 37.73 | -233 | +243 (music already decaying, rms 0.05) |

Summary (39 events): visual events precede the nearest bass onset by a median of 45 ms (mean |offset| 95 ms; only 14/39 within 50 ms, 28/39 within 100 ms) and the nearest any-onset by a median of 36 ms (20/39 within 50 ms). The chance baseline for random times is 25 % within 50 ms / 49 % within 100 ms for bass and 40 % / 72 % for any onset because the track is dense; the measured 36 % / 72 % (bass) and 51 % / 79 % (any onset) are barely above chance. Cross-correlation of the frame-diff signal with the onset-strength envelope peaks at +40 ms with r=0.03 (essentially flat). Against the 129 BPM beat grid, only 4/37 events are within 50 ms (chance 22 %). CONCLUSION: the sync is LOOSE: the video is edited to the music's sections (hook, build, drop) and a handful of strong accents, not frame-locked to every beat. The accents that are really tied: (1) the title card cut f625 sits ~80 ms before a loud bass/transient hit (rms 0.05 > 0.17 at 20.88 s); (2) the helmet drop f618, the iris f624 and the pizza drop f30 are within 15-45 ms of an onset; (3) the title-card cut-out f663 lands in a deliberate 0.28 s audio silence and the music returns 130 ms later with the fight's first big hit (f677 at 22.53, bass 22.48, +/-56 ms); (4) the dark hold ends/spin (f607) and the darkening (f521) are not on beats (+350/-139 ms). Instrument split: bass accents = fight hits after the drop (f677, f692, f762, f860, f902, f959, f1001, within -111..+33 ms), mid-range (snare/clap) onsets nearer the pre-drop slashes (f143, f157, f171: -68..-71 ms), hi-hat has no association.

Camera punches (`audio_sync.py`, speed > 18 px/f): 11.3, 20.83, 22.1, 22.4, 22.57, 25.4, 26.0, 26.1, 28.33, 30.07, 30.2, 31.97, 32.5, 32.83, 33.37, 34.3 s: median +23 ms to the nearest bass onset, 4/16 within 50 ms, 12/16 within 100 ms.

---
## Evidence images (all under study/evidence/)
`ita_t00_03.png`, `ita_t03_07.png`, `ita_t04_08.png`, `ita_t08_12.png`, `ita_t13_17.png`, `ita_t17_23.png`, `ita_t22_26.png`, `ita_t25_29.png`, `ita_t30_34.png`, `ita_t35_39.png` (filmstrips with frame ids), `ita_ev_austria_entry_f78_93.png`, `ita_ev_napoleon_entry_f166_181.png`, `ita_ev_spain_entry_f226_241.png`, `ita_ev_hero_hit_f404_419.png`, `ita_ev_eyes_powerup_f590_626.png`, `ita_ev_fight_start_f671_702.png`, `ita_ev_f1_f6_loop.png`, `ita_staging_envelope.png`, `ita_crop_hero_outline.png`, `ita_crop_slash_f157_f172.png`, `ita_crop_impact_f410_f680.png`, `ita_crop_crack_water_f700_f808.png`, `ita_crop_cannon_hatpop_f873_f905_f910.png`, `ita_eyes_states.png` (plus two earlier eye crop files that mis-framed the hero: `ita_eyes_states_f440_f612.png`, `ita_eyes_states_f607_f612.png`, ignore).

## Corrections to MEASURED_SO_FAR.md
* ITA outro is 1.67 s (f1133-f1183), not ~3 s; it is a warm-mauve duotone (sat ~66), not pure B&W.
* ITA title card is 38 frames = 1.27 s (f625-f662); the music "drop" is a 0.28 s silence + return at 22.2 s with the first bass hit at 22.48 s, the card ends inside the silence.
* ITA ball outline is 6-8 px at 576 (4.5 % of ball diameter) with ball diameter 137-153 px (24-27 % of canvas width), larger than the MAL figure.
