# ART.md - Quantitative craft spec of the Vioball look (Phase 1, art side)

Source: the two references only (MAL = Malaysia clip, ITA = Italy clip), 576x576, 30 fps, frame n = (n-1)/30 s.
Everything below was measured from the extracted PNGs (assets/references/mal|ita/%04d.png). Evidence crops are in
`study/evidence/art_*.png` (nearest-neighbour or cubic upscales, coordinates in the caption of each image).
Frame ids are written `mal228` / `ita300`. Conversion to our canvas: 1080 / 576 = 1.875.

Measurement caveats (stated once, not excuses): the clips are lossy-compressed and soft by ~1 px, so thin lines are measured as
FWHM (half-maximum width between the line core and its local background) or as "equivalent width" (integrated darkness / length).
Absolute accuracy on a 4-5 px line is about +-0.3 px, on a 1-2 px line about +-0.4 px. The font of the subtitles cannot be identified
from pixels; only its metrics are given. Country names of map regions are inferred from map position (hex + centroid are the measured facts).

---------------------------------------------------------------------------------------------------------------------------------

## 1. PALETTE (hex = median of flat pixels, local 5x5 std < 2-4; spread = per-channel std inside the cluster)

Swatch sheet of everything below: `study/evidence/art_palette_swatches.png`.

### 1.1 Ocean (slate blue) and vignette
| state | hex | spread | share of flat px | frames |
|---|---|---|---|---|
| ocean, MAL centre/mid (r<0.9 of half-width) | **#4B597E** (75,89,126) | 0.6-0.7 | 52-69 % | mal60/250/560/700 |
| ocean, ITA centre/mid | **#4A5A80** (74,90,128) | 1.5 | 18-29 % | ita100/300/1000 |
| ocean, ring r = 0.9-1.1 (frame edge mid-points) | #49567B / #47557C / #47577D | 1.2 | | all |
| ocean, corners r >= 1.1 | **#445073** (MAL) / **#425075** (ITA) | 1.7 | | all |
| dark power-up ocean | **#1E253C** (30,37,60) | 1.0 | 50 % at mal450 | mal442-554 |

Vignette (radial bins of ocean-only pixels, r = distance from centre / 288): flat #4B597E up to r = 0.9, -2.5 % at r = 1.0 (#49567B),
-9 % at the corners (#445073 = 0.91x centre in R,G,B). It is applied to land too (terracotta #B7665B -> #A25B52 at (23,487) = 0.89x). Rule:
**radial multiply, flat up to r = 0.9 (r = distance from centre / 288), 0.975 at r = 1.0, 0.90-0.91 at the corner (r = 1.41), i.e. about rgba(0,0,0,0.09) at the corner**.
Ocean texture: per-channel std 0.03-0.8 in flat 30x30 blocks (mal60, mal100, ita100): **no grain, no noise, no gradient other than the vignette**.
Land fills: std 0.3-0.8 (the terracotta std 1.7 is the vignette gradient, 16 levels / 100 px at the frame edge). Flat vector fills.

### 1.2 Neighbouring land fills (every distinct flat fill found; vignette-free, taken at r < 0.8)
| hex | where (centroid in 576 frame, frame) | probable region (inferred) | seen in |
|---|---|---|---|
| **#B7665B** (183,102,91) | (167,460) mal250 | Sumatra / Indonesian islands (south-west) | MAL (also #BD6B58 ITA = Balkan south east) |
| **#7D87B6** (125,135,182) | (219,111) mal250 | Siam/Thailand block | MAL; ITA #7C88B9 |
| **#8EA26B** (142,162,107) | (158,113) mal250 | Burma coast strip | MAL (ITA #8D9B69 = Alpine/Habsburg block, see below) |
| **#6C9C8C** (108,156,140) | (386,104) mal250 | Cambodia/Laos | MAL; ITA #68978C = France/Germany block (largest area, 13.6 %) |
| **#C78C53** (199,140,83) | (451,146) mal250 | Vietnam | MAL; ITA **#CD8D4F** = Germany/Poland (top right, 7.9 %) |
| **#334F9C** (51,79,156) | mal640 bottom right | N Borneo | MAL only |
| **#9F8DB2** (159,141,178) | (436,110) ita100 | Hungary/Balkans purple | ITA |
| **#8D9B69** (141,155,105) | (207,240) ita100 | Switzerland-Austria olive | ITA |
| **#4F9754** (79,150,84) | (212,401) ita100 | **ITA hero land, normal state** (Italy, Sardinia, Corsica) | ITA |
| **#446FD4** (68,111,212) | (222,353) ita500 | Venice/Veneto highlight (conquered region) | ITA f462-1000 |
| #386F41 | (452,286) ita100 | dark green region (Balkans) | ITA |
| #606A4F, #466466 | small | small dark-green/olive islands | ITA |
Observation: the same colour is reused for equivalent roles (a "pastel orange", a "teal", a "lavender", a "terracotta", a "sage"). The fills are
unsaturated mid-lightness colours: L* 55-70, chroma 20-45 (except the hero land and the recolours, see 1.3). All fills are 20-40 % less saturated than the hero.

### 1.3 Hero landmass (normal, recoloured, powered-up)
| clip | normal | after territory change | during/after power-up |
|---|---|---|---|
| MAL (Malay peninsula) | **#F2B22D** (242,178,45) mustard-yellow, 5.1 % of flat px (mal1-397) | **#E7782A** (231,120,42) orange north + **#2D884A** (45,136,74) green south, switch at f399-403 (yellow px 3868 -> 9 between f397 and f403) | same orange/green lit (f556-566) and dark under the overlay (#E7782A -> #56301E, #2D884A -> #163528). No yellow returns until f697 (yellow 7770 px) when the hat is on and the territory is "re-claimed" |
| ITA (Italy) | **#4F9754** green (10-11 k px) | Venice area -> **#446FD4** blue from f462, Italy green -> **#EBAD33** gold (f488-510: green 6.8 k -> 3 px, gold 0 -> 4.9 k px), small islets **#DCA200** | gold (#EBAF34 = #EBAD33, same hex as the Roman helmet #EBAC34) is kept after the power-up (f673-745: gold 2.8-4.4 k px) |

Territory change is NOT a gradual tint: MAL changes the land within 1-2 frames (f399 shows a green spot of ~10 px radius spawning on the peninsula,
f400 shows the finished orange/green split; `art_territory_change_mal398_402.png`); ITA changes region by region (a blue wipe f462-470, gold f488-494,
`art_territory_change_ita466_496.png`). Re-colouring is a hard swap to a *more saturated* colour (hero fills are chroma ~110-130 vs 20-45 for neighbours).

### 1.4 Dark power-up overlay (derived from the SAME static map pixels before/after, camera static: pan 0)
MAL f430 (lit) vs f442 (dark), ITA f518 vs f530, per palette colour (ocean, terracotta, orange, lavender, teal, sage, mustard, purple), linear fit dark = k*lit + b:
- MAL: k = 0.357 / 0.330 / 0.367 (R/G/B), b = 3.3 / 7.7 / 12.4 -> alpha = 1-k = **0.64 / 0.67 / 0.63**, overlay colour b/alpha = **(5, 11, 20)**
- ITA: k = 0.370 / 0.368 / 0.375, b = 2.1 / 3.1 / 12.6 -> alpha **0.63 / 0.63 / 0.63**, colour **(3, 5, 20)**
- Result: **overlay rgba(4, 8, 20, 0.64)** (#040814 at 64 %). Per-colour ratio dark/lit: ocean 0.40/0.42/0.48, terracotta 0.38/0.40/0.49, orange 0.37/0.39/0.52.
Ramp (brightness of whole frame): MAL f431-441 (11 frames = 0.37 s) 97.5 -> 42.2: progress .06 .13 .23 .35 .46 .58 .69 .78 .89 .96 1.0 (ease-in-out, almost linear in the middle, ~11 %/frame);
ITA f519-529 (11 frames): .04 .11 .17 .26 .38 .50 .63 .76 .84 .94 1.0. Both start after a 1-6 frame near-freeze (MAL f425-430 mean abs diff 0.4-0.5 vs 6.5 local median; ITA f517-518).
The overlay darkens the whole frame including the balls (ball flag white #E0E2E4 -> ~0.4x); the ball stays readable because the flag fills remain lighter than the darkened ocean (see 4.8).
Return to light: MAL f556 (brightness 71.8 -> 90 -> 95.5 in 2 frames, a flash-in), ITA f611-614 (64 -> 87 -> 112 -> 123, 3 frames).

### 1.5 Ink and line colours
| item | hex | measure |
|---|---|---|
| ball/hat/eye/weapon outline | **#0C070D** (12,7,13); measured cores #05070C / #030304 / #0C070D -> use **#0A0709** | darkest core px median (k-means ita300/ita500/ita1000); #35333D in mal250 is the hat fill, not ink |
| coastline | **#2F2033** (47,32,51) on ocean/terracotta side, core lum 25-35 (never reaches the ball-ink black) | darkest-quartile ridge px: mal60 #372432, mal250 #2F2033, ita100 #1E312F, mean ridge lum 55-62 |
| country border | **#292D28** to #2B2224, mean ridge lum 70 (lighter than coast), core lum ~20 | ita100 border region, mal250 border region |
| ground shadow | multiply by (0.67, 0.70, 0.78) = **black-navy overlay rgba(15,15,30,0.33)** | fit of ocean (73,89,127)->(53,65,98), terracotta (183,102,91)->(122,73,76), mustard (242,178,45)->(164,125,45): slope 0.657/0.674/0.695, b = 5.0/5.0/9.7 |
| cel-shade band on ball | multiply 0.67 neutral = **rgba(0,0,0,0.33)** | flag white #E0E0E0 (224) -> 150 (0.67) in 8 Italy balls |
| crack | **#162449** (22,36,73) core, #0F1A3F darkest | ita700 (y=425: 75,89,128 -> 22,36,73) |
| dust puff | **#D4D9F0** (212,217,240), shaded underside #C7CEE5 | ita700, 22x11 px and 23x12 px |

### 1.6 Title cards (speed-line cards)
Card frames: MAL f567-606 (40 frames = 1.33 s, begins with a circular iris from the map f566->567, ends with a hard cut f606->607), ITA f625-662 (38 frames = 1.27 s, iris dark-green disc visible at f624, hard cut at f662->663).
Three flat tones only, no gradient, no dark lines, **rays are static (ring cross-correlation shift 0.00 deg on all 24 frame pairs tested)**; only the ball/hat/prop animates on top.
| card | base (60 %) | mid wedge (28 %) | light wedge (11 %) |
|---|---|---|---|
| MAL navy | **#131B3A** (19,27,58) | **#1A2349** (26,35,73) | **#242E5F** (36,46,95) |
| ITA dark green | **#0B251D** (11,37,29) | **#102F23** (16,47,35) | **#163E2F** (22,62,47) |
Wedges: constant angular width, all vertices at one point near the frame centre (best fit (288,300) +-12 px): **~33 lighter wedges per 360 degrees**
(counts 29/34/31/42 at R = 215/250/275/300 corrected for visible arc), angular width **3.9-4.4 deg** (arc 11 px at R = 215, 17 at 250, 21 at 275, i.e. widens linearly with radius = triangles from the centre, no taper to a point).
Both light tones are interleaved randomly (tones: ~2:1 mid:light). Evidence `art_card_rays_mal590.png`, `art_card_rays_ita645.png`.
Subtitle on the card: "MALAYSIA" / "L'ITALIA!" white fill, black stroke, cap height 36 px, top at y ~ 45 px, centred above the ball.
Hero ball on card: MAL ball diameter ~230 px = 40 % of width (no hat) with songket hat (see 3.8); ITA ball is partly hidden by helmet + shield.

### 1.7 Outro (ITA only) - desaturated, not neutral grey
Frames f1131-1133: chroma mean 55 -> 35 -> 21 -> 15 and brightness 115 -> 78 in **3 frames**. Result is a plum-tinted monochrome: ocean #412F38 (centre #615056, corners #3A292F, edge #392730), darkest #0B050A,
text/white #F9F7FB. Grey clusters (mean of RGB): 43, 58, 73, 90, 166, 242 plus black 7. Tint ratio G/R = 0.72, B/R = 0.86 (gradient map of grey).
Divider: **1 px wide, x = 289 (50.2 %), colour #FAF7FB**, full height, **blinks** (on f1164-1170, off f1172-1176, on f1178-1182). 576 px frame: SUBSCRIBE text bbox x 27-287 (width ~225-260 px = 40-45 % of frame), LIKE ~90 px wide + black disc thumb button ~90-128 px (x 420-548) centred at y ~ 495.
Evidence `art_outro_ita1170.png`. MAL has no B&W outro; it ends with a fade to white (brightness +48 in the last 6 frames f1178-1183) after a Singapore cameo.

### 1.8 Subtitle and comment card
Subtitle: fill **#FFFFFF**, stroke **#080A0F** (8,10,15) round joins, outer soft dark halo. **Cap height 36 px median (26-44) = 6.25 % of canvas width** (141 MAL + 160 ITA detections), stroke ~4.5 px above the glyphs (col profile mal60 x=129: 0,8,15,17,0 then white) and ~7 px below (soft shadow offset down), i.e. ~12-13 % of cap height + a 2-3 px drop; width of "ONE FOR ME..." = 190 px (5.3 cap heights per 13 chars). Condensed bold sans (Bebas-like). Position is NOT fixed: top y median 170 (MAL) / 138 (ITA), range 42-463; it sits just above the active ball group; centre x median 257 / 269 (slightly left of the middle). Evidence `art_subtitle_mal60.png`.
Comment card: white **#FFFFFF** rounded rectangle, **294 px wide (51.0 %), x 141-434 (centre 287.5)**, corner radius ~8 px (1.4 %), MAL 77 px high (y 11-87, one line), ITA 94 px (y 2-95, two lines). Avatar circle 25 px (MAL #0277BB with white "G"; ITA #586BC4 with "S"). Handle in grey (#6B7EA5-ish, small 7 px text), body text #001212 dark, three icons below (thumb up, thumb down, comment). Present f7-110 (0.20-3.67 s) MAL, f7-82 (0.20-2.73 s) ITA; enters by sliding down from the top edge with overshoot: card bottom y per frame MAL 22, 43, 59, 70, 77, 82, 84, 85, 86, 87 (10 frames, exponential ease-out, 63 % of the travel in the first 3 frames). Evidence `art_commentcard_mal60.png`.
VIOBALL watermark: 30 % white, bottom centre - not to be copied.

### 1.9 Ball flag colours as rendered (k-means inside ball, flat px; flag white is NOT pure white; eyes are #FEFEFE)
| ball | colours |
|---|---|
| MY | red **#B80001**, white **#E0E2E4**, blue **#010060**, yellow crescent/star **#F2B22D** (#A47C2B in shaded part) |
| NL | red **#A01925**, white **#E7E6E7**, blue **#1E3C79** (shaded #122954) |
| UK | red **#B00E27**, white **#DFE0DF**, blue **#001B5A**, hat #39373F, hat band red #B4232B-ish |
| PT | red **#E80000 / #DF0000**, green **#015702** (#1D793C lit) |
| IT | green **#00703C**, white **#E5E4E5**, red #BA1D22 |
| AT | red **#BF1D26**, white **#E7E6E7**, green hat #376F43 |
| FR | blue **#021D48**, white **#E0E0E0**, red **#C81D1E** |
| ES | red/yellow, yellow **#DCA200**, steel helmet **#C2CBD8** |
Flag shading: **white flag stripe = #E5E5E5 (not #FFFFFF); a hard-edged lower band at x0.67** (see 3.2); no gradient. The flag is a flat vector drawing warped on the sphere.

---------------------------------------------------------------------------------------------------------------------------------

## 2. INK AND LINE WEIGHTS

### 2.1 Ball outline (FWHM on rays through the whole circle, top/side arcs because the lower arc is contaminated by the shadow and the shade band)
14 balls, ball outer diameter d from ellipse fit of the outer ink edge (mean of the two axes):
| frame / ball | d (px) | d % of width | ink FWHM (px) | ink % of d |
|---|---|---|---|---|
| mal228 MY | 128 | 22.2 | 4.60 | 3.59 |
| mal228 NL | 125 | 21.7 | 5.10 | 4.08 |
| mal372 MY | 149 | 25.8 | 6.25 | 4.20 |
| mal408 NL | 138 | 24.0 | 5.40 | 3.90 |
| mal426 PT | 134 | 23.3 | 5.40 | 4.02 |
| mal735 MY (hat) | 167 | 29.0 | 6.80 | 4.07 |
| ita30 IT | 171 | 29.7 | 6.00 | 3.51 |
| ita84 IT | 158 | 27.5 | 6.00 | 3.79 |
| ita102 IT | 146 | 25.3 | 5.50 | 3.77 |
| ita138 IT | 149 | 25.9 | 5.40 | 3.63 |
| ita192 IT | 138 | 24.0 | 5.10 | 3.68 |
| ita300 IT | 138 | 24.0 | 5.00 | 3.62 |
| ita336 IT | 142 | 24.6 | 5.50 | 3.88 |
| ita354 IT | 132 | 22.9 | 4.90 | 3.72 |
**ink = 3.82 % of ball diameter (std 0.20 %, min 3.51, max 4.19; through-origin slope 0.0382, residual std 0.30 px).** The ink scales with the ball (zoom), it does not stay constant in px.
Uniform: the top arc, sides and bottom agree within 0.2-0.5 px (mal228 MY top 4.7 / side 4.5; ita300 top 5.0 / side 5.0; ita192 5.1 / 4.9); **no tapering, no thick-thin calligraphy**, round caps. Evidence `art_ballink_it_ita300.png`, `art_ballink_nl_mal228.png`.
At 1080 wide: median ball d = 24.3 % = **262 px -> ink 10.0 px** (range d 234-321 px -> 8.9-12.3 px). Note: that is thicker than the 6-8 px of the current CLAUDE.md for balls of that size.

### 2.2 Other line weights (relative to ball ink = 1.00)
| element | measure | px @576 | relative | frames |
|---|---|---|---|---|
| ball body | FWHM | 5.0-6.0 (d ~140) | 1.00 | above |
| eye outline | FWHM around white blob | 3.4-3.95 (ita300), 3.6-3.95 (ita192), 4.45-4.8 (ita84), ~4.0 (mal250 right eye) | **0.75-0.80** (2.8-3.0 % of d) | ita300, ita192, ita84, mal228 |
| hat outline (crown edges/top) | profile | left 4.0, right 3.5-4, top 3.3 | **0.80** (ball 4.5-5) | mal250 UK hat |
| hat detail (red band edges) | profile | 2.5-3.0 | **0.55** | mal250 |
| sword/sabre outline | perpendicular profile, 9 positions | **1.75 (run <60), ~2.2 FWHM** | **0.40-0.45** (1.6-1.7 % of d) | mal250 NL & UK sabres |
| sword blade inner width | | NL 15.0 (blade 96 px long = 0.77 d), UK 10.2 (123 px = 0.91 d) | | |
| coastline | equivalent width (integrated darkness/length) | **1.0-1.1** (mal60 1.11, mal250 0.97, ita100 1.08-1.09) up to 1.6 in busy windows | **0.22 (0.20-0.30)** | mal60, mal250, ita100 |
| country border | equivalent width | **1.3-1.4** (ita100 1.40, mal250 1.26) | 0.27 | |
| crack | FWHM at the ball, tapering to hairline | **5.5 near the contact point**, ~2 mid-length, <1 at tips | 1.0 near, 0.4 mid | ita700 |
| ring shock-wave | FWHM, white 10 % alpha | ~2.5 | - | mal397 |
Coast width does not scale with camera zoom: equivalent width 1.62 px at mal608 (wide) vs 1.63 px at mal640 (zoom ~1.6x). Rule: coast 2.1 px and border 2.6 px at 1080 constant in screen space.
Hierarchy to apply: **ball 1.00 > hat 0.80 > eye 0.75 > hat/prop inner detail 0.55 > weapon 0.45 > border 0.27 > coast 0.22.**

---------------------------------------------------------------------------------------------------------------------------------

## 3. BALL ANATOMY

### 3.1 Size on screen
Ball outer diameter (14 balls): median **24.3 %** of frame width, range 21.7-29.7 %, mean 25.0 %. In the hook the hero is 28-30 % (ita30/66: 29.7 %/29.9 %, mal60 29.5 %); rivals in group frames 22-25 %. Cards 40 %.
With hat the silhouette is much taller than wide (UK + top hat: ball 133 px, hat adds 0.68 d).

### 3.2 Ground shadow, cel shade band
- Shadow on the ground: **ellipse width 0.93-0.97 d, height 0.18-0.19 d (aspect 5:1; mal720 158x32 for d~167, mal640 135x29, ita1000 107x21 for d~140)**, visible fully when the ball is airborne (fill ratio 0.91-0.99); for a grounded ball its centre sits at the ball's bottom ink (+0.02 d) and the ball hides the upper half (visible protrusion 0.11-0.17 d below the ball). **Hard-ish edge: 10-90 % transition ~2-3 px (slight blur, seen in `art_fx_crack_ita700.png`)**. Colour rgba(15,15,30,0.33) over whatever is beneath (ocean OR land: it multiplies the land colour, it is not a grey stamp). When the ball jumps the shadow stays on the ground and shrinks/fades (mal645-650).
- **Cel-shade crescent: yes, exists.** A flat bottom band: lum ratio 0.67 (224 -> 150) on flag white, hard edge (223 -> 150 in 3 px, no gradient), thickness at the bottom centre **0.08 d (0.07-0.09; 10-13 px at d 132-171)**, upper edge a gentle arc parallel to the ball silhouette (a crescent = silhouette minus silhouette shifted up by 0.08 d). Seen on all 8 Italy balls measured and in the MY ball. It lies under the ink, over the flag (flag stripes keep their colour, only darkened). Evidence `art_shade_bottom_ita300.png`. There is **no highlight** (no white rim light, no specular); the top is the plain flag colour (flag white shows a slight top-to-mid darkening 238 -> 224 over 0.3 d in ita300, ~6 %).
- Hat crown has the same cel logic: right 12 % of the crown darker (#39373F -> #2C2831, 0.79x), hard edge, `art_hat_uk_mal250.png`.

### 3.3 Flag warp
Horizontal stripes are arcs convex downward (sphere seen slightly from above): stripe centre y vs x on mal60 (d = 165): -3.5, -1.5, 0, +0.5, -1.5, -3 px at x/d = -0.3..+0.3 -> sag **~0.02 d at |x| = 0.3 d**, fit **dy = 0.22 d (x/d)^2**. mal228 (d 128): sag 2 px at +-0.3 d (0.016 d). The Italy vertical boundary is straight in front view, curved when the ball is rotated (f540-552 MAL spins: stripes go vertical/diagonal). **Warp is mild (cylindrical), no heavy fisheye**.

### 3.4 Eyes
- No mouths, no pupils, no brows (a thin inked lid line appears only inside the slit shapes).
- Eye = white #FEFEFE fill + ink outline 0.75x ball ink.
- **Neutral oval:** interior ~0.26 d wide x 0.26-0.33 d tall (ita300 36x36 and 23x35 px at d 138 -> 0.26 d and 0.17x0.25 d for the squeezed side eye; ita84 35x47 / 37x45 at d 158 = 0.22 x 0.29 d). With ink the outer eye is 0.33 d.
- **Eye pair:** centre-to-centre **0.40-0.43 d** (mal228 0.40, ita84 0.42, ita192 0.43, ita300 0.39), vertical centre **0.00 to -0.07 d** (slightly above the ball centre); the pair slides sideways with look direction/rotation, the far eye is narrower (perspective: 23 vs 36 px).
- **Angry slit:** interior **0.30 d wide x 0.10-0.14 d tall** (NL 39x14 px at d 125 = 0.31 x 0.11 d; UK 38x13; AT 46x21 = 0.32 x 0.14), axis tilt **11-18 deg, inner end lower** (V shape; fitted angles 102/76, 108/79, 100/74). Far eye 24-26 px wide (0.19-0.21 d).
- **Flat bored slit** (NL f228-408): same as above but ~0.09 d tall with a straight top.
- **Half-lid smug dome** (MAL hook f60-106): white dome with flat bottom (right eye visible as semicircle ~35 px).
- **Shock / wide:** ita30-ish/ita300 circles 36 px (0.26 d).
- **Closed arcs ^ ^** (ITA f1-6, `ita_f1_f6_loop`): thin ink arcs (outline only).
- **Squeezed '> <'/ 'V' scar** after being hit: ink wedge across the flag (MAL f400-440, ITA f469-520 "V" on the flag, drawn in ink over the flag, 3-4 px).
- **Determined at power-up:** MAL f554-566 slits ~0.30 d x 0.11 d tilted 15-18 deg, then widening (f568-574) to 0.34 d x 0.14 d.

### 3.5 Weapons
Sabre blade = flat two-tone shape (light #F0F2F7 edge, #AEB6C8 mid) with 1.75-2.2 px outline, rounded tip. NL sabre: 96 px = 0.77 d long, 15 px = 0.12 d wide; UK sabre: 123 px = 0.91 d, 10 px = 0.075 d wide, gently curved. Hand/guard = a round orange (#E87F1E-ish) or red/gold knob (~25 px = 0.20 d) with a gold ring guard, attached to the ball's side near the eye line. `art_sword_nl_mal250.png`. Sword motion smear = same blade shape without outline at ~50 % opacity (mal396-397).

### 3.6 Hats
Top hat (UK, mal250): crown trapezoid **0.68 d wide at the top (90 px) -> 0.59 d at the base (78 px)**, crown height ~0.55 d, brim **1.02 d wide x ~0.17 d tall**, total height **0.68 d**, crown fill #39373F with a vertical right-side shade band, red hat band #B4232B 0.07 d high with 2.5 px outline; hat outline 3.3-4.3 px. Brim overlaps the ball top by ~0.33 d. `art_hat_uk_mal250.png`.
Songket tanjak (MAL card): ~1.1 d wide, 0.9 d tall, dark red #AE2C3A / #8D1D2A with gold dot pattern and gold #E0B030 edge lines; helmet (ITA): gold #EBAC34 with red #CE2C27 crest ~0.5 d, outline 0.8x.

---------------------------------------------------------------------------------------------------------------------------------

## 4. MAP CARTOGRAPHY CRAFT

1. **Coast generalisation.** Ocean-mask contours, Douglas-Peucker at epsilon 0.7 / 1.0 / 1.5 / 2.5 px keep **15-18 / 9.3-11.5 / 6.5-7.2 / 4.4-5.2 vertices per 100 px of coast** (mal60 16.8/11.0/6.6/5.2; mal250 14.6/9.6/6.7/4.4; ita100 14.6/9.3/6.9/4.4; mal700 18.2/11.5/7.2/4.8; ita1000 15.6/9.6/6.5/4.8). So the coast is **a smoothed 1-2 px amplitude wobble with a period of ~10 px at 576 (one vertex per 10 px at eps 1)**, no long straight GIS segments and no pixel stair-steps; it is curved (sub-pixel smooth) not a visible polygon. Spacing at 1080: ~19 px. Evidence `art_coast_mal60.png`.
2. **Islets:** smallest kept land specks are 4-9 px in area (2-3 px diameter, 0.4 % of frame width), median 6 px (ita), 30 px (mal): small islands are kept (Sumatra offshore, Corsica, Sardinia, Balkans archipelago) but as 1-3 px specks with the 1 px ink drawn around them; no islet labels.
3. **Coast ink:** 1.0-1.1 px equivalent width, colour #2F2033 (dark purple-navy, NOT black), core lum 25-35, always on the land side of the boundary, constant in screen space. Land vs ocean contrast is by fill colour, not by a halo or glow; no inner shadow/bevel on land; no outer glow on water.
4. **Borders:** NOT just colour changes. Internal borders are drawn as separate dark lines 1.3-1.4 px (equivalent), colour #292D28..#2B2224, hand-wobble identical to the coast (`art_border_mal250.png`, `art_border_ita100.png`). Adjacent countries always get different pastels, same ink line.
5. **Texture:** none (see 1.1). No paper grain, no hatching, no map labels, no rivers, no relief; text on the map = only the watermark. Frame content is hand-inked flat vector.
6. **Historical entities:** Spain/France/Austria are not separate shapes on the map (they appear as balls); the map is the modern-ish/regional political map with Venice/Veneto, Naples regions re-coloured on demand (ITA blue #446FD4), and Sumatra/Borneo blocks coloured as colonial blocks. The hero's own land is the only region with a saturated fill.
7. **Territory colour change during power-up:** see 1.3 - hard swap to a *more saturated* hue (yellow -> orange+green; green -> gold), then the global 64 % dark overlay (1.4); on the overlay the hero land stays distinguishable: #E7782A -> (74,54,43) and #2D884A -> (35,53,38) against ocean (30,37,60).
8. **Contrast measurements (WCAG ratio, flag vs land, normal -> after):** MY red #B80001 vs yellow land **3.68** -> vs orange **2.34** -> vs green **1.56**; MY white #E0E2E4 vs yellow **1.45** -> orange 2.27 -> green **3.42**; MY blue #010060 vs yellow 9.56 -> orange 6.08 -> green 4.04; IT green #00703C vs normal land green #4F9754 **1.72**, vs gold **3.11**; IT white vs gold 1.57. Flag red vs ocean = **1.00** (!). Ink #0C070D vs ocean 2.88, vs green land 5.54, vs orange 6.77, vs gold 10.0. **Conclusion: the colour contrast between flag and land is often ~1-1.5; the ball is separated from the land by (a) the 10 px ink outline, (b) the 0.33 shadow, (c) the saturation gap. Our engine must keep the thick uniform ink and the shadow, it cannot rely on palette contrast.**
9. Vertex/edge cleanliness: no jagged GIS noise, no double lines at the coast, ink never clipped by the ball (balls overlap the map and sit above ink).

---------------------------------------------------------------------------------------------------------------------------------

## 5. FX LOOK

| FX | shape | colour / alpha | size | frames |
|---|---|---|---|---|
| **Slash arcs** | thin crescent, tapered at both ends, concentric (several parallel arcs 5-8 px apart), follows the blade path, **no triangle cone** | pale blue-white, ~40-55 % alpha (peak #8B96B5 on ocean 72,88,120), soft edge, no outline | thickness 2-4 px at the centre, radius 0.9-1.5 d, sweeps 90-160 deg | mal396, mal620, mal651-662, ita157-172 |
| Sword smear | blade shape repeated 2-3x, no ink, motion-blur | #BFC6DA ~50 % | length of the blade | mal396-397 |
| **Impact ring** | thin circle | white 10 % alpha (peak 92,107,139 on 73,88,120 = +19), FWHM ~2.5 px | diameter 1.7 d (213 px at d 124) | mal397-398 |
| Impact spark ticks | tiny lens-shaped slivers radiating from the ring | pure white 255, 100 % | ~14 px long x 2.5 px | mal397-398 |
| Motion blur (ball) | red/colour smear trailing the ball along motion, ball stretched | ball colours, blur ~25 px | PT ball: bbox f630 143 px (rest) -> f648-651 **204 x 102 = 1.43 x 0.71 (area preserved 1.01)**, f652 1.20, f654 1.03 | mal648-654 |
| **Squash/stretch** | area-preserving ellipse along velocity; hold 4 frames at peak (f648-651) then 3 frames elastic return (1.20 at f652 -> 1.03 at f654); the mask keeps flag/ink deformed with it | - | stretch 1.43, squash 0.71 | mal648-654 |
| Dust puff | white-lavender pill (no outline), darker underside, appears in pairs at the ball's feet | #D4D9F0, shade #C7CEE5, 100 % | **22x11 px and 23x12 px at d 140 = 0.16 x 0.08 d** | ita700, mal616, mal650 |
| Splash dots (flying) | 3-6 tiny white specks | #E8EEFA | 4-6 px | mal626, mal644 |
| **Ground crack** | thin ink lines painted flat on the map (over land AND ocean, not clipped), branching Y/V, tapering | **#162449 solid**, 5.5 px at the contact, hairline at the tips | 1.0-1.2 d long (from ball bottom) | ita700, mal704-730 |
| Radial speedlines (power card) | see 1.6, static, 33 wedges, 4 deg | 3 tones | full frame | mal567-606, ita625-662 |
| Territory spawn bloom | small green blob (10 px radius) grows on the land then the whole region flips | #2D884A 100 % | 10 px | mal399 |
| Hat pop / spin | hat leaves the head rotating 90-180 deg, keeps ink and shade, motion-blurred at peak | - | - | mal646-660 |

All FX are drawn WITHOUT outlines except crack and dust puffs; slash arcs and rings are low-alpha, which is why they never read as "white triangle cones".

---------------------------------------------------------------------------------------------------------------------------------

## 6. ENGINE RULES (numbers to code; evidence frame in brackets)

Notation: W = canvas width (1080), d = ball outer diameter in px.
1. **Ball diameter** hero 24-30 % W, rivals 22-25 % W (median 24.3 %; hook 28-30 %). Cards 40 %. [mal228, ita30, mal590]
2. **Ball ink = 0.038 d**, uniform, round caps/joins, colour #0A0709. For d = 262 -> 10 px. No taper. [14 balls in 2.1]
3. **Eye outline = 0.75 x ball ink; hat outline 0.80 x; hat band/prop inner lines 0.55 x; weapon outline 0.42 x.** [2.2]
4. **Coast ink = 2.1 px @1080 constant in screen space (equivalent width, colour #2F2033); border ink 2.6 px colour #292D28; do not scale with camera zoom.** [mal608 vs mal640, mal60]
5. **Ocean fill #4B597E flat, land pastels from the list in 1.2, no noise; global vignette: radial multiply, flat up to r = 0.9 (r in half-width units, 1.0 = middle of an edge), 0.975 at r = 1.0, 0.91 at the corner (r = 1.41).** [mal60, ita100]
6. **Coast = Douglas-Peucker-smoothed wobble: 1 vertex per ~10 px @576 (19 px @1080) at 1 px tolerance, Catmull-Rom/Bezier through them, amplitude 1-2 px; keep islets down to 2-3 px diameter (min area 4 px @576).** [4.1-4.2]
7. **Hero land #F2B22D (MY) / #4F9754 (IT); recolour = instant swap to #E7782A + #2D884A (MY, 1-2 frames, green blob bloom first) or #EBAD33 gold (IT) with a blue #446FD4 wipe on a neighbouring region; neighbours stay pastel.** [mal397-403, ita462-510]
8. **Dark power-up = overlay rgba(4,8,20,0.64) over map AND balls, 11 frames @30 fps (0.37 s) ease: .06 .13 .23 .35 .46 .58 .69 .78 .89 .96 1; preceded by a 1-6 frame freeze (MAL 6, ITA 2); returns in 2-3 frames.** [mal431-441, ita519-529]
9. **Card = 1.27-1.33 s: iris-in from the map, 3 flat tones base/mid/light (#131B3A/#1A2349/#242E5F navy for MAL; #0B251D/#102F23/#163E2F for ITA), ~33 static wedges of 4 deg from a point at (0.50 W, 0.52 H), subtitle cap height 0.0625 W, hard cut out.** [mal567-606, ita625-662]
10. **Shadow = ellipse 0.95 d x 0.185 d at the ball bottom +0.02 d, multiply rgba(15,15,30,0.33), edge blur 2.5 px; airborne -> stays on ground, shrinks.** [mal720, ita1000]
11. **Cel shade = bottom crescent 0.08 d thick, rgba(0,0,0,0.33), hard edge, flag white = #E5E5E5, eyes #FFFFFF; no highlight.** [8 Italy balls]
12. **Flag warp = stripe y offset dy = 0.22 d (x/d)^2 (downward bow), no strong lens.** [mal60, mal228]
13. **Eyes:** pair spacing 0.41 d, y offset -0.03 d, neutral interior 0.26 d circle (outer 0.33 d), angry slit 0.30 d x 0.12 d tilted 11-18 deg inner-down, far eye 0.2 d wide; no mouth, no pupil, no brows. [2.4 table]
14. **Weapon blade length 0.77-0.91 d, width 0.075-0.12 d, outline 0.42 x ball ink, two-tone blade; hand knob 0.20 d.** [mal250]
15. **Top hat: crown 0.68 d wide, brim 1.02 d, total height 0.68 d, overlaps head by 0.33 d, crown shade band on the right 12 %.** [mal250]
16. **Slash arc = 2-3 concentric thin tapered crescents (2-4 px at 576 => 4-8 px @1080), radius 0.9-1.5 d, white-blue at 40-55 % alpha, no outline, no cone.** [mal396, mal620]
17. **Impact ring = circle 1.7 d diameter, white 10 % alpha, 2.5 px; + 4-6 white lens ticks 14 x 2.5 px (x1.875 @1080).** [mal397]
18. **Squash/stretch on knock-back: 1.43 x 0.71 (area preserved), 4 frame hold, 3 frame return (1.20, ~1.10, 1.03); add colour-streak smear along the axis.** [mal648-654]
19. **Dust puffs: pair of pills 0.16 d x 0.08 d, #D4D9F0 with #C7CEE5 underside, no outline.** [ita700]
20. **Ground crack: painted on the map plane (over land and ocean), colour #162449, 5.5 px at the contact tapering to hairline, branches 2-3, length ~1.1 d, no shadow.** [ita700]
21. **Subtitle: cap height 0.0625 W, #FFFFFF fill, #080A0F stroke ~0.0078 W (4.5 px @576 -> 8.4 px @1080) + 7 px soft drop; position floats just above the action group.** [mal60 etc.]
22. **Comment card: 0.51 W wide centred, radius 1.4 % W, slides from the top with overshoot 10 frames, visible 0.2 s -> 3.7 s.** [mal7-110]
23. **Outro (ITA only): 3-frame desaturation + 30 % darkening (plum monochrome), divider 1 px at 0.502 W colour #FAF7FB blinking, SUBSCRIBE left / LIKE + black thumb disc right.** [ita1131-1182]
24. **Do not rely on palette contrast between flag and land (red vs ocean is 1.00); always keep the full-strength ink + shadow.** [4.8]

---------------------------------------------------------------------------------------------------------------------------------

## Evidence index (study/evidence/)
art_palette_swatches, art_coast_mal60, art_border_mal250, art_border_ita100, art_ballink_it_ita300, art_ballink_nl_mal228, art_shade_bottom_ita300, art_shade_bottom_mal372,
art_subtitle_mal60, art_commentcard_mal60, art_commentcard_ita60, art_sword_nl_mal250, art_hat_uk_mal250, art_fx_ring_mal397, art_fx_slasharcs_mal396, art_fx_dust_mal650 (shows only motion blur; dust puffs are measured on the ita700 crack crop),
art_fx_puff_mal616, art_fx_crack_ita700, art_card_rays_mal590, art_card_rays_ita645, art_outro_ita1170, art_territory_change_mal398_402, art_territory_change_ita466_496.

## Not measurable / open
- Font identity (only metrics given). Exact radii of the slash arcs: three arcs seen only at low contrast in motion; thickness/alpha measured, radius from visual estimate (0.9-1.5 d).
- Exact blur of the shadow edge (estimated 2-3 px from crop, no clean step edge to fit).
- Hat/weapon sizes are from the two hats/swords with clean views (UK top hat, NL/UK sabres); other props (cannon, pizza, keris, shield) not measured here.
- Country names of fills are inferred from position (hex and centroid are measured).
