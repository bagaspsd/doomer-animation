# VIOBALL STUDY (Phase 1: deep reference study, no scene code)

Sources: the two uploaded Vioball clips only, **Malaysia** (`ssstik.io_1798597486901.mp4`) and **Italy** (`ssstik.io_1798597616613.mp4`). Both are 576x576, 30 fps, 1183 frames (39.43 s), AAC audio.
Every number below was measured from the extracted frames (`assets/references/{mal,ita}/%04d.png`, frame n = (n-1)/30 s) and the two audio tracks. Full tables and evidence images:

| file | content |
|---|---|
| `study/MAL.md` (372 lines, 22 evidence images `study/evidence/mal_*.png`) | Malaysia: timeline, staging, camera moves, hit list, animation measurements, beat sync |
| `study/ITA.md` (254 lines, 24 evidence images `study/evidence/ita_*.png`) | Italy: timeline, title card, B&W outro, staging, animation, beat sync |
| `study/ART.md` (274 lines, 23 evidence images `study/evidence/art_*.png`) | palette, ink weights, ball anatomy, cartography, FX, 24 numeric engine rules |
| `assets/references/sheet_{mal,ita}_*.png` | contact sheets (every 15th frame) |
| `study/cam.py`, `summ.py`, `audio_sync.py`, `study/mal_scripts/`, `study/ita_*.py` | the measurement scripts (reproducible) |

Reference frames are third-party material: they stay local (gitignored), they are used for measurement only, and the VIOBALL watermark is never reproduced.

## 0. Honest limits of this study
- 30 fps source: true 60 fps hit-stop cannot be measured; thin lines are measured as FWHM (+-0.3 px on 4-5 px lines, +-0.4 px on 1-2 px lines).
- Fight ball positions were read by eye (+-3 frames) where the auto-tracker leaks into hats; those rows are marked "read" in MAL.md.
- Not measurable: the subtitle font identity (only metrics), exact slash-arc radii (thickness/alpha are measured, radius is an estimate 0.9-1.5 d), the exact ray count of the title cards (about 24-33), the shadow edge blur (2-3 px estimated).
- Country names of map fills are inferred from position (hex and centroid are measured).

## 1. CORRECTIONS TO WHAT WE BUILT BEFORE (measured facts that contradict our earlier keyframes and notes)
| earlier assumption (CLAUDE.md / my keyframes) | measured in the references |
|---|---|
| ink 6-8 px at 1080 for all balls | **ink = 3.82 % of the ball diameter** (std 0.20 %, 14 balls): about **10 px on a 262 px ball** at 1080; it scales with zoom and has NO taper |
| balls ~30+ % of the frame | median **24.3 %** of frame width (21.7-29.7 %), 40 % on the card |
| 3-frame hit-stop on every clash | **no true hit-stop exists** in either clip (no run of identical frames at impacts). Only 1-6 frame near-freezes right before the dark power-up, and a 9-frame near-freeze under the dark overlay (ITA f598-606). Impacts = 1-frame flash + 6-11 % scale punch + camera punch, then 8-10 frames of settling |
| radial speedlines also during the dark build | cards are the only speedline moment: **MAL 40 frames = 1.33 s (f567-606), ITA 38 frames = 1.27 s (f625-662)**, static rays (rotation 0.00 deg), 3 flat tones, hard cut in and out (a 1-frame iris disc precedes it) |
| fight teleports between islands | the whole fight (13.6 s MAL, 11.4 s ITA) stays inside **~1.2 x 1.1 frame widths of ONE regional map view**; the camera does all the travelling (whips 100-250 px, zoom 1.0-2.1x); characters are never teleported |
| yellow impact star + big white rings | impact = small spark ticks (14 x 2.5 px @576) + a thin circular ring (1.7 d, **10 % white**, 2.5 px) for 6-9 frames; slash arcs are thin tapered crescents at 40-55 % alpha, no outline, **no cones** |
| glowing/neon map, dark void | flat slate-blue ocean `#4B597E`, flat pastel land, 1-2 px ink coast, **no glow, no gradient except a faint corner vignette** |
| B&W outro as a plain grey split | ITA outro is a plum-tinted desaturated monochrome (sat 66/255), **1.67 s (50 frames)**, white divider 5-6 px @576 that grows upward in ~9 frames; MAL has no B&W outro: it ends on a seamless **loop push-in** back to the hook framing |
| subtitles at 16 % from the bottom, fixed | subtitles sit **in the upper part**, floating just above the active group (top y median 170 px MAL / 138 px ITA of 576), cap height 6.25 % of the width |
| comment card as dark UI | **white** YouTube-style card, 0.51 W wide, slides in from the top in 10 frames (exponential ease-out with overshoot), visible 0.2-3.7 s |

## 2. PALETTE (hex = median of flat pixels; sources ART.md 1.x)
- **Ocean** `#4B597E` (MAL) / `#4A5A80` (ITA), flat (std < 0.8). Vignette: radial multiply, flat up to r = 0.9 (r = distance/half-width), 0.975 at r = 1.0, **0.91x at the corners** (`#445073`); applies to land too.
- **Land fills** (flat, L* 55-70, chroma 20-45): terracotta `#B7665B`, lavender `#7D87B6` / `#9F8DB2`, sage `#8EA26B` / `#8D9B69`, teal `#6C9C8C`, tan/orange `#C78C53` / `#CD8D4F`, Borneo blue `#334F9C`, hero normal: MAL mustard `#F2B22D`, ITA green `#4F9754`.
- **Hero territory recolour = a hard swap to a MORE saturated colour, not a tint:** MAL yellow -> orange `#E7782A` (north) + green `#2D884A` (south) in 1-2 frames (f399-403, a 10 px green bloom first); ITA green -> gold `#EBAD33` region by region over f488-510, with a blue `#446FD4` wipe on the conquered neighbour; MAL later blooms back to yellow (f679, f991-1003). Neighbours stay pastel. The hero land is the scoreboard of the fight.
- **Dark power-up overlay: rgba(4,8,20,0.64)** over map AND balls (solved from static pixels, alpha 0.63-0.67), ramp **11 frames @30 fps** (0.37 s): .06 .13 .23 .35 .46 .58 .69 .78 .89 .96 1; it is preceded by a 1-6 frame near-freeze; release in 2-4 frames (a slightly over-bright flash-in). Dark ocean `#1E253C`.
- **Ink** `#0C070D` (use `#0A0709`); **coast** `#2F2033` (1.0-1.1 px equivalent @576 => 2.1 px @1080, constant in screen space); **borders** `#292D28`, 1.3-1.4 px => 2.6 px @1080.
- **Ground shadow** multiply rgba(15,15,30,0.33); **cel shade** bottom crescent rgba(0,0,0,0.33), 0.08 d thick, hard edge, no highlight. Flag white is `#E5E5E5`, eyes `#FFFFFF`.
- **Crack** `#162449`, **dust** `#D4D9F0` (underside `#C7CEE5`).
- **Title cards:** MAL navy `#131B3A` base / `#1A2349` mid / `#242E5F` light; ITA green `#0B251D` / `#102F23` / `#163E2F`; ~33 wedges of ~4 deg from a point at (0.50 W, 0.52 H).
- **Subtitle** fill `#FFFFFF`, stroke `#080A0F` (~0.0078 W + a soft 2-3 px drop), condensed bold (Bebas-like). **Comment card** white `#FFFFFF`, avatar circle, grey handle, 3 icons.

## 3. CARTOGRAPHY CRAFT (ART.md section 4)
1. Coast = a smoothed hand-inked wobble: Douglas-Peucker keeps **~10 vertices per 100 px @576 at 1 px tolerance** (about 1 per 19 px @1080), curves are sub-pixel smooth (Catmull-Rom/Bezier through those points), 1-2 px amplitude, **no straight GIS segments, no stair-steps**.
2. Islets down to 2-3 px diameter (min area ~4 px @576) are kept as specks with a 1 px ink ring; no labels, rivers, relief or texture; the only text on the map is the watermark.
3. Borders are separate dark ink lines (1.3-1.4 px @576) with the same hand wobble as the coast; adjacent countries always get different pastels.
4. Balls always sit above all map ink (ink is never clipped by a ball).
5. Contrast: flag vs land is often only 1.0-1.7 (flag red vs ocean = 1.00). **Balls are separated by the thick ink outline, the 0.33 shadow and saturation, not palette contrast**, so those three are mandatory; on the dark overlay the lit hero land stays distinguishable because the swapped colour is more saturated.
6. Entities: modern-ish regional political map; era recolour only for the hero and one neighbour (Venice blue, Borneo blue); Spain/France/Austria are balls, not shapes.

## 4. CAMERA STAGING AND FIGHT CHOREOGRAPHY
### 4.1 Frame structure (both clips are 5 blocks)
| block | MAL | ITA |
|---|---|---|
| hook (static) | 0-3.6 s, tight on the hero + 3 durians, comment card f7-110 | 0-2.6 s, hero with pizza, comment card f8-80 |
| rivals (locked wide / slow drift) | 3.97-11.1 s locked wide (216 static frames), UK drops from the top, NL slides in f217, PT slides in f287 | 2.8-13.3 s slow drift, Austria falls in f85, Napoleon dives f171, Spain flies in f226 |
| convergence hit + recolour | stab f396, land recolours f399-400 | f410 all three hit, hero lies 90 deg, gold takeover f485-510 |
| dark build + title card | dark f431-441, hold, snap upright f550, flash f554, hat f563, **card f567-606 (1.33 s)** | dark f519-529, hold, eyes sharpen f610-612, helmet drops f618, iris f624, **card f625-662 (1.27 s)** |
| fight | 20.2-33.8 s (~21 beats) | 22.1-34.27 s |
| aftermath + gag | 33.8-39.1 s static 160 frames; SG cameo; loop push-in | 34.27-37.5 s tableau, "SORRY, ITALY..." |
| ending | seamless loop push-in (+34 %, f1176-1183) | B&W outro 1.67 s |

### 4.2 Camera move vocabulary (MAL.md 1.4 has every move with frames and numbers)
- **Hold** (pan <= 0.6 px/frame) for 7.2 s in the rivals view and 5.3 s in the aftermath: stillness is part of the look.
- **Impact punch**: instant onset on the impact frame (+-1), +5-14 % zoom and 20-35 px pan, exponential decay ~0.7-0.8 per frame, no overshoot (7-8 frames).
- **Whip**: onset = the knock-back frame, peak 57-105 px/frame, 8-12 frame decay, horizontal motion-blur smear up to ~350 px; the camera follows the knocked ball and re-centres on the landing spot (lag 0-2 frames).
- **Zoom-out snap / reveal**: -17 to -37 % in 5-13 frames with a bell velocity profile (peak/mean ~1.5-2.1); no rotation anywhere.
- **Hard cuts** only at: MAL f567 (card), f607 (card -> map), f751-772 (close-up), f1015 (aftermath); ITA f625, f663, f1029, f1133.

### 4.3 One coherent map (proved)
The fight camera centre never leaves +-0.31 frame widths; the zoom swings 1.0-2.1x; the fight migrates slowly peninsula -> Borneo -> peninsula by whips. The same coastlines reappear after every hard cut.

### 4.4 Choreography rules (derived)
1. A fight beat = anticipation (1-4 frames) -> dash with squash/stretch -> **impact frame** (flash + 6-11 % punch + ring + 4-6 spark ticks + dust pair) -> knock-back arc -> landing squash -> 8-10 frames settling.
2. Rivals enter ONE BY ONE with different physics: fall from above as a blurred streak, slide in from the side, dive-bomb onto another rival; each landing = squash + dust pair.
3. The convergence hit is the end of the argument; the power-up follows it (lying hero, closed eyes, then eyes open).
4. Wave structure: the title card is followed by a locked wide frame for ~7 frames, then a push-in, then hits. The 1v1 and dogpile beats alternate; props (cape, cannon, shield) add variety.
5. Aftermath is a static tableau with bandaged rivals, then the punchline.

## 5. ANIMATION POLISH (measured)
- **Squash/stretch** area-preserving: flight height x1.17, landing height x0.86 / width x1.20 (ITA); knock-back **1.43 x 0.71** held 4 frames then 3-frame elastic return (1.20 -> ~1.10 -> 1.03) (MAL f648-654); slide-in NL 1.88 -> 0.93 -> 1.12 in 10 frames; idle bounce period 13.4-14 frames = one beat (129 BPM), squash peaks 44 ms before the kick grid, aspect 1.03-1.20.
- **Hit-stop:** none (see section 1). Our engine keeps an optional hold but defaults to 0; the reference look is flash + punch + whip.
- **Slash arcs:** 2-3 concentric thin tapered crescents, 2-4 px @576 (4-8 px @1080), radius 0.9-1.5 d, white-blue 40-55 % alpha, no outline, life 4-5 frames, plus diamond spark ticks; weapon smear = the blade shape repeated 2-3x without ink at ~50 % opacity.
- **Cracks:** thin tapering ink lines (`#162449`, 5.5 px at the contact -> hairline), 2-3 branches, ~1.1 d long, painted flat in the map plane and persistent; in the references they are not clipped to land (ITA f700 sits mostly over sea), MAL stages them on land. Our rule: draw in map space at the contact point and stage impacts on land.
- **Dust/ring:** pair of pills 0.16 d x 0.08 d `#D4D9F0`; ring 1.7 d, 10 % white; both last 6-9 frames.
- **Hat pop:** the hat leaves rotating 90-180 deg, keeps ink and shade, motion-blurred at the apex, lands with a bounce (MAL f958-994, ITA f241-244).
- **Motion blur:** colour smear along the motion axis (~25 px) on fast balls and on camera whips.
- **Weapons attach with a small coloured hand knob (0.20 d) at the ball edge** near the eye line, no arms; blade 0.77-0.91 d long, 0.075-0.12 d wide, 0.42x ink outline.
- **Eyes** (pair spacing 0.41 d, y -0.03 d): neutral circle 0.26 d (0.33 d with ink); angry slit 0.30 d x 0.12 d tilted 11-18 deg inner-down; bored flat slit; half-lid dome; shock circle; closed arcs; squeezed "> <" (two thin wedges) and "V/Lambda" scars; **eyes swap in ONE frame**, no morph. Power-up sequence: closed/V scars while lying -> opening (single vertical lens + small lower lens, rotated) -> half-open slits with thin lid ticks -> sharp angry slits (inner end lower, 2 tiny brow ticks) -> card with slits 0.34 d x 0.14 d.

## 6. BEAT SYNC (both tracks ~129.2 BPM, `study/audio_sync.py`, MAL.md 4, ITA.md 4)
- The music is NOT frame-tight to every visual: camera punches/hit frames sit at a median 129 ms (MAL) / 45 ms (ITA) from the nearest bass onset, close to the chance level; visuals trail audio by 1-3 frames.
- What DOES lock: **card cut** (MAL f567: +6 ms to the beat grid; ITA f625 about 80 ms before a loud hit), **card text swap** (MAL -1 ms to a voice onset), **the cut into the fight lands in silence** (MAL 0.4 s before the bass drop; ITA inside a deliberate 0.28 s silence at 21.88-22.16 s) with the **first big hit on the drop** (ITA f677 within 56 ms of the 22.48 s bass onset; MAL f622 on the drop), **subtitle pops** (median 48 ms to voice onsets), darkening and flash placed in quiet gaps.
- Therefore our sync rule: lock the **structural** events (card cut, silence gap, first drop hit, dark ramp, outro) to beats.json exactly; keep ordinary hits near kicks but with the reference's looseness (visuals 0-3 frames late), not metronome-perfect.

## 7. GAP ANALYSIS: our previous episode vs the references (why it was rejected)
Neon/void background, glow pools, white concentric rings, big yellow stars covering faces, island teleports, 30 % balls with 7 px ink, white-triangle whip cones, egg-shaped hero, giant headgear stack, dark UI comment card, bottom-placed subtitles, speedlines everywhere, 3-frame hit-stops, vertical-9:16 map crop with islands far apart.

## 8. DECISIONS FOR PHASE 2 (to be implemented and then proven by the Phase 3 side by side)
1. Map renderer: pastel flat land + 2.1 px coast + 2.6 px borders in screen space, Douglas-Peucker + Catmull-Rom smoothing at 19 px spacing @1080, vignette, era recolour (hard swap), dark overlay rgba(4,8,20,0.64).
2. Ball renderer: ink 0.038 d, hierarchy hat 0.8 / eye 0.75 / detail 0.55 / weapon 0.42, shadow ellipse 0.95 d x 0.185 d, cel crescent 0.08 d, downward flag bow dy = 0.22 d (x/d)^2, eyes per catalogue, hand-knob weapons.
3. Motion module: cubic/spring easing, area-preserving squash/stretch (1.43 x 0.71 knock-back, 1.17 / 0.86 landing), thin curved slash arcs, ring + sparks + dust pair, map-plane cracks, hat pop physics, motion-blur smear, camera: hold / punch / whip / bell zoom (never rotating), coherent regional view with the travelling done by the camera.
4. Layout for 1080x1920: the reference is 1:1, so we stage the same coherent regional view in a taller crop (more map above/below, balls at 24 % of the WIDTH, subtitles in the upper third floating above the action, comment card on top).
5. Hit-stop default off (not in the reference); flagged to the user for a decision.


## 9. Phase 2/3 corrections (numbers found by the module agents while checking pixels, and by the Phase 3 side-by-side loop)
Measured on mal397 / mal804 / ita700 / mal715 etc. by the MOTION, BALL and MAP agents; these supersede the earlier values in sections 1-5:
- **Impact ring:** peak pixel rgb (145,158,195) on ocean (75,89,126) = **~38 % white** (not 10 %); radius ~**0.8 d** (diameter 1.6 d at d = 130), line ~0.0165 d. Implemented alpha 0.34, r 0.76 -> 0.82 d, 6-9 frames.
- **Slash arc:** main crescent ~**0.07 d wide** at its widest (vertical FWHM 8-13 px @576, MAL 3.4) with a fading, tapered tail, plus two thin (0.02 d) concentric arcs; white-blue 40-55 % alpha, no outline. Phase 3 found that at our scale the main crescent has to be drawn **0.115 d** wide with a brighter head (alpha ~0.9 at the head) to read like mal804, because of the soft video edges of the reference.
- **Comment card slide has NO overshoot** (monotonic 22..87 px per frame table); the "overshoot" in section 1 was wrong. Measured table implemented (mal10 shows 78 px at k = 4).
- **Cracks:** 1.0-1.25 d long, root ~0.07 d wide, mostly lateral/downward from the ball bottom, 2-3 branches with kinks; painted flat in the map plane (clip to the land polygon), persistent.
- **Hat seat** covers 0.3-0.5 d of the ball (tophat 0.37, dutch 0.35, morion 0.5, bicorne 0.42, tyrolean 0.29, tanjak 0.3); hats deform with the ball only about half as much as the body (exponent ~0.45), otherwise a squashed ball turns the brim into a pancake.
- **Angry eye pair:** spacing **0.46-0.48 d** (not 0.41 d), eyes sit 0.0 to +0.1 d BELOW the centre; angry slit 0.30 x 0.12 d, tilt 14-18 deg.
- **Songket/tanjak ink** is only ~0.45x the ball ink (fine pattern); weapon ink 0.42x.
- **Dark overlay** verified numerically: mal430 pixels through (1 - 0.64) * src + 0.64 * (4,8,20) match mal442 within 3 levels on land and ocean.
- **Phase 3 additions:** (a) the hook shot is tighter than the median: ball **29 % W** (z 1.2), subtitle chunks are 2-4 words with white-fill cap height **64 px @1080 (5.9 % W)**, i.e. our cap parameter is 0.0585 W not 0.0625 W; (b) the camera whip blur must be a smooth directional gaussian (sigma = length / 3.2), not a copy stack, and must NOT fire on the impact punch (threshold 40 px/frame); (c) event times must be snapped to the 30 fps grid or the flash/ring land a frame late; (d) the hero lying on its side keeps its eye SHAPES upright (vertical lens) while the pair layout turns (`eyes.pairRot`); (e) bandages: X plaster on the forehead (upper right), no head wrap, droopy bored lids (tears are our addition).
