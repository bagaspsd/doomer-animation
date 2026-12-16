# Camera catalogue: what the reference Shorts actually do (measured on FIVE videos)

Sources: japan (60.5 s), lottery (57.7 s), memory (77.8 s) = the three primary references; railroads (65.2 s) and tickets (63.3 s) = the two extra uploads
(`/root/.claude/uploads/.../48b725ab-...Railroads...mp4`, `95961c48-...Tickets...mp4`). 1080x1920, 30 fps. Pooled: **324.5 s, 88 shots, 83 transitions, 135 moves**.
Everything below is reproducible with `scripts/motion/`:
`shot_catalogue.py` (shots, transitions, moves, stats, `--check` PASS/FAIL), `shot_lens.py` (focal length / FOV), `shot_follow.py` (lead room, lag), `shot_path.py` (world-space path),
`shot_focus.py` (blur sigma, DoF, racks), `whip_blur.py` (full-resolution blur and the translation/zoom speed split). Use the venv `/home/user/ws/r13/venv/bin/python` (needs cv2).
Study output (per-shot json, 6 fps strips of every shot, catalogue per video): `/home/user/ws/r13/study/camera_catalogue/` (`catalogue.md`, `catalogue_*.md`, `shots_*.json`, `strips_*/`, `lens/`, `follow/`, `focus/`, `blur/`, `control/`).

Conventions: px are 1080-wide px; %W = percent of the frame width; scale>1 = push-in; dx>0 = content moves right (camera pans/trucks left); dy>0 = content moves down (camera tilts/cranes up).
Per-move extents are sums over the move; whole-shot sums of long perspective-heavy moves drift (quote per move).

## 1. Shot and transition budget (per 60 s Short)
- **16 shots per 60 s** (2.7 per 10 s; per video 1.7 railroads, 2.5 tickets, 2.6 lottery, 3.3 japan, 3.3 memory). Shot length: median **2.8 s**, p10 1.3 s, p90 7.0 s, mean 3.7 s, max 16.7 s. Histogram (n=88): <1 s 7, 1-2 s 20, 2-3 s 19, 3-4 s 13, 4-6 s 14, 6-8 s 8, >8 s 7. Long takes (6-17 s) hold the payoff / the continuous travelling scenes (railroads 0-9.9 s, 13.6-21.7 s, lottery 18.7 s waiting room, japan 10.9 s).
- **Transitions: 83 in 324.5 s = 15 per 60 s.** 77 (93%) are cross-dissolves (73 plain, 2 on a moving camera / prop anchor, 1 same-layout light change, 1 fade through white). 6 (7%) are non-dissolve links: 3 occlusion wipes (a body/hat/object fills the lens), 2 prop-wipes (the scene shrinks into a framed picture), 1 whip-link (railroads 9.9 s, a blurred forward rush into the next place). **Hard cuts: 0.** Two 1-frame camera snaps exist inside japan's takes (see section 8).
- **Dissolve length: median 0.31 s (9-10 frames), p10 0.19, p90 0.40 s** (n=76; per video japan 0.24, lottery 0.31, memory 0.36, tickets/railroads 0.30). The camera keeps moving through the dissolve and the next shot's move is already running (94% of shots have their first move starting <0.6 s after the boundary, median 0.23 s).
- Transition detection on new footage (`shot_catalogue.py`): hard cuts, blend dissolves, **dissolves under camera motion (phase-aligned blend)**, fades, tracking-loss wipes and a structural-change detector for match dissolves/prop-wipes. Recall against my manual ground truth on the three references: **58/58 transitions (100%)**; precision is only 55% (45 extra candidates of 104 on the three references; on railroads/tickets most `scene-change?` candidates were fast camera moves and were removed after viewing 64 event strips). So: auto output = candidate list, review the `scene-change?` ones by eye (`overrides/*.json` hold the reviewed lists: `keep_events` / `add_events`).

## 2. Static vs moving
- 97% of shots (85 of 88) contain at least one detected move; 72% of the time is inside a move. 10 of 88 shots are >= 50% hold. Holds are alive: slow creep on hold frames 0.008-0.021 ln-scale/s (1-2%/s zoom) and 0.5-2 px jitter (smooth authored rig, no handheld; CAMERA_CURVES.md agrees).
- Moves per take: 1.5 on average. **Moves per 10 s: 4.2 (25 per 60 s)**.

## 3. Move vocabulary (135 moves; per 60 s in brackets)
| type | share | per 60 s | notes |
|---|---|---|---|
| push-in (dolly, mostly) | 44% | 10.9 | default; to a face, prop, phone; ends in a hold |
| whip-speed (translation >= 60 px/frame) | 16% | 3.9 | tilt/crash zoom inside a take; not a transition |
| pull-out / reveal | 16% | 3.9 | reveals the 2nd character or the consequence |
| orbit / arc (far and near layers move in opposite directions) | 7% | 1.8 | slow, 2-4 s |
| diagonal (truck + tilt) | 6% | 1.5 | |
| pan / truck | 6% | 1.5 | follow a walker, scan to a door |
| tilt / crane | 4% | 1.0 | |
| mixed | 2% | 0.6 | |
25% of moves carry > 3 deg roll. 82% of moves show parallax between the top and bottom bands (real 3D camera moves).

## 4. Typical move: length, speed, extent, easing (n=135; p10 / median / p90)
- Length: 0.38 / **1.33** / 3.05 s.
- Extent: zoom factor x1.03 / **x1.4** / x4.9 (|ln s| 0.03 / 0.34 / 1.6); translation 12 / **160** / 920 px.
- **Speed, translation and zoom reported separately (peak, 3-frame smoothed):** translation 0.09 / **1.35** / 7.0 %W per frame (= 41 %W/s median, 210 %W/s p90); zoom 0.24 / **2.9** / 11 % per frame. Mean over the move: translation 0.07 / 0.50 / 2.1 %W/frame; zoom 0.18 / 1.06 / 3.7 %/frame. 27% of moves exceed 3.5 %W/frame in translation; 50% exceed 3 %/frame in zoom (zoom is the bigger share of the speed).
- Easing: ease-out (fast start, decelerates) 39%, bell 33%, ease-in with hard stop 28%. (CAMERA_CURVES: decay 40 / ramp 29 / bell 16, the same families.)
- **Whips are not motion-blurred** (see 7.2): the frame is crisp at 20 %W/frame.

## 5. Lens: real focal length / FOV (item: perspective, not guesswork)
Method (`shot_lens.py`): LSD line segments -> RANSAC vanishing points -> two finite orthogonal VPs give f = sqrt(-(v1-c).(v2-c)) (principal point at the centre), 5 frames per shot, median. Vertical FOV = 2 atan(1920/2f); equivalent mm on a 36 mm tall x 24 mm wide portrait sensor = 18/tan(FOV/2).
Validation: synthetic rooms with known f: median error -0.9%, p90 19% (30/30 valid); inside one real shot the 5 estimates spread 31% (cv, median), so a single shot's FOV is good to about +-25%. Estimates exist for **83 of 88 shots** (5 shots lack two orthogonal finite VPs: top-down / frontal views).
- Pooled vertical FOV: p10 36 deg, p25 59, **median 73.4 deg (24 mm eq.)**, p75 88, p90 96. Class counts (ultra >= 95 deg, wide 65-95, normal 40-65, tele < 40): wide 43 (49%), normal 17 (19%), tele 13 (15%), ultra 10 (11%), n/a 5.
- By video (median FOV / mm eq.): japan **83.6 deg / 20 mm**, lottery 73.2 / 24, memory 72.9 / 24, railroads 76.4 / 23, **tickets 44.5 deg / 44 mm (normal-tele: counter/talking shots)**. Takeaway: the world scenes are wide 20-24 mm (70-85 deg); the counter dialogue scenes use a longer 40-50 mm lens. This matches the engine table LENS (wide 76, normal 55, tele 32); use 75-85 deg as the default and 45-55 deg for talking heads.
- **Dolly vs zoom during pushes** (35 push/pull moves with |ln s| >= 0.25 and a valid f at both ends): zoom fraction = ln(f_end/f_start)/ln(scale): median **0.32** (IQR -0.16 .. 0.76); 51% < 0.35 (dolly-like: FOV constant while the image grows and the near layers outgrow the far ones), 20% mixed, 29% > 0.75 (zoom-like). Reading: pushes are mostly camera travel with a small lens narrowing (typically 30% of the image growth); FOV change per push is small, median ln(f1/f0) = +0.14 (x1.15). Second, independent check: 82% of moves show top-vs-bottom layer parallax (a zoom would give none). Low confidence on any single move (f +-25%); consistent with CAMERA_CURVES.md section 7 (cannot separate, majority dolly).
  Rule: keep fov constant (within 15%) and move the camera; let FOV narrow ~15% during a 1-1.5 s push if you want the zoomy feel.

## 6. World-space camera path (16 moves, method stated)
Method (`shot_path.py`): pinhole camera; f from section 5; subject distance Z0 = f * D / d0 with the head diameter assumed D = 0.45 m (cartoon proportions; **every metre value scales with D, +-30%**) and d0 = head diameter in px at the move start (read off the frame, +-15%). Subject image growth s = exp(sum of the centre-layer ln scale) gives dolly = Z0 (1/s - 1) (negative = toward the subject); truck = -sum(tx_centre) Zm / f; crane = sum(ty_centre) Zm / f; orbit = (sum tx_top - sum tx_centre)/f (the far layer shifts relative to the subject when the camera arcs); tilt = sum(ty_top)/f. Tracker error +-60 px of 1080.
Representative moves (id: video time; Z0 subject distance; dolly, truck, crane in metres; orbit / tilt in degrees):
R1 railroads 0.2-2.0 s Z0 2.5 m, dolly -0.5, truck -0.2, orbit 4; R2 2.5-3.6 s Z0 3.0, dolly +0.5, orbit 36; R3 13.9-17.3 s Z0 1.75, dolly -0.24, truck -0.16, crane +0.3, orbit -50 (boss walks to the camera, camera backs and arcs); R4 17.6-19.0 s Z0 1.5, dolly -0.2, truck -0.3, orbit 49; R5 19.6-21.2 s Z0 2.2, dolly -0.1, truck -0.7; J1 japan 4.9-6.9 s Z0 2.1, truck -1.0, orbit 37 (tracking two walkers); J4 30.0-32.0 s Z0 1.7, dolly -0.4; J2 43.9-44.9 s Z0 1.7, dolly -0.6, truck +1.8; M1 memory 10.7-13.0 s Z0 3.2, dolly -0.9, orbit -21, tilt +12; M2 32.0-35.7 s Z0 1.4, dolly -0.55, crane -0.6, orbit -20, tilt -21; L1 lottery 54.9-55.8 s Z0 2.4, dolly +1.4 (backs away from the agent); L3 24.1-25.4 s Z0 4.0, dolly -1.7 (jeep); R7 32.1-33.9 s Z0 3.4, dolly +0.5, orbit 47; R8 58.3-59.3 s Z0 3.1, dolly -0.2; R9 54.8-56.3 s Z0 1.2, dolly -0.14, tilt -11; L2 8.6-10.4 s (f unreliable, 5100 px) discard.
Summary (n=16, 15 with a plausible FOV): subject distance Z0 median **2.3 m** (1.2-5.8); camera dolly median **|0.5| m** per move (0.1-1.7 m); truck median |0.18| m (max 1.8); crane median |0.16| m; orbit angle median |10| deg (range 1-50 deg; the orbit moves 36-50 deg); tilt median |4| deg (max 21). In "subject distances": a push-in moves 15-35% of the way to the subject (x1.2-x1.6 image growth) in 1-1.5 s; an arc is 35-50 deg over 1.5-3.5 s.
Caveats: R2/R7 orbit values (36-47 deg) are high because the far layer includes the moving train/characters; L2's f is an outlier. Treat the table as order of magnitude (+-40%).

## 7. Follow shots, lead room and lag (17 follow/track shots, MIL head tracker initialised on a head box; background motion = median of top/bottom/ring fits)
Shots: railroads R1-R5, R7-R9, japan J1-J4, memory M1-M2, lottery L1-L3 (L2/L3: camera static or the subject is a car: negative controls). Tracks were checked on 12-frame overlay strips.
- **Subject screen position** (px of 1080x1920 relative to the centre): median dx +49 px (+4.5% W), median dy **-78 px (the subject sits ABOVE centre, 4% of H)**; range dx -215..+251, dy -471..+209.
- **Lead room along the travel direction** (subject offset from the centre in the direction of travel; negative = room in front): median **+5.7 %W** (IQR -3.5 .. +17.8). So the camera does NOT lead the subject on average: the subject sits on or slightly ahead of the centre of the frame in 11 of 17 shots; clear lead room (-7..-34 %W) only when the subject walks toward/with the camera (R3 -9.8, J3 -34, L1 -10.6, J1 -7.8).
- **Follow ratio** (camera displacement along travel / subject world displacement): median **0.91** (n=16, IQR 0.5-1.3): the camera covers about 90% of the subject's travel; values > 1 (R1 1.35, J1 1.26, J2 1.9, R5 3.7) are camera arcs/pushes that exceed the walker.
- **Lag in frames** (acceleration cross-correlation of camera vs subject along travel, only shots with corr >= 0.7: R2, R5, L1, R7, J2): **0, +1, 0, +4, -9 frames** (positive = camera late): the camera starts and stops within 0-4 frames (0-0.13 s) of the subject in 4 of 5; start/stop edge times could be read in 8 shots and give -6..+4 frames except M2's start (+38: the kids start walking before the camera drifts). In 9 of 17 shots both camera and subject are already moving at the shot start, so there is no start to time (moves begin at the dissolve).
- Rule: follow with a near-zero lag (0-4 frames), hold the walker within +-15% W of the centre, and use leading only for approach shots (lead room 10-30% W in front); do not add a long smoothing lag.

## 8. Rack focus and depth of field (`shot_focus.py`, sigma = extra Gaussian blur in px at 1080 relative to the sharpest 4% frames of the video)
- DoF look per shot (85 measured): **background clearly blurred (ring sigma - centre sigma >= 3 px): 16 shots (19%), median difference 5.2 px (IQR 4.0-9.0 px; lottery up to 18 px in the vignette close-ups)**; centre blurred (focus on the foreground/prop with the subject behind) 3 (4%); deep focus 66 (78%). My earlier claim "always shallow DoF" was wrong: most shots are deep-focus; shallow DoF is a close-up/dark-scene look (memory dark scenes, lottery vignette CUs, japan hammer/button).
- **Racks.** Automatic detection failed twice: (1) sliding-window delta-sigma >= 4 px: 91 events, visual check of the top 14: 2 real (precision ~14%); causes: scene content entering, dissolves, flares, zoom changing the apparent blur; (2) the same with a same-content filter (edge correlation >= 0.55) and with a still-camera filter: 12 candidates, 0 additional real racks (all lighting changes / characters entering). Therefore racks were verified frame by frame and measured: **7 racks**, sigma (centre / background) start -> end and duration (10-90%): japan 0.0-1.1 s (35 f) centre 5.9->2.1, background 14.4->5.2 (the wide shot sharpens onto the button while the camera pushes); japan 1.1-1.6 s (24 f) background 7.9->3.7 (far character sharpens after the tilt); japan 2.1-2.8 s (17 f) centre 2.7->0.8; memory 0.8-1.5 s (<=20 f) centre 0 -> 5.5 as the push ends on the ticket; memory 42.6-43.0 s (8 f) centre 4.2->1.0, background 19.5->8.6 (polaroid -> boy); tickets 0.0-1.2 s (17 f) background 9.5->11.4 (counter scene eases soft as the camera pushes); memory 2.8-4.6 s (59 f) slow drift 9.5->12 (not a pull). All are inside a camera move or a take start, none on a locked camera. Soft end sigma 5-19 px, duration 8-35 frames (0.3-1.2 s). 7 of 88 shots (8%); fewer than the 10 requested because no other plane-to-plane focus change could be verified (list in the handoff).

## 9. Blur and the speed split (full resolution, `whip_blur.py`)
148 fast events (translation >= 38 px/frame = 3.5 %W, or zoom >= 3 %/frame; 8-frame spacing) in the five videos: 44 translation-dominated, the rest zoom-dominated. Directional blur test on the 1080x1920 frame at the peak frame (gradient ratio along/across the motion vs calm frames of the same shot; blur length by re-blurring the calm frame): **116 of 148 (78%) are sharp**; shutter fraction (blur length / px per frame) median **0.02** (n=44; p75 0.11, p90 0.25); 11% of translation events show >= 0.25 shutter. Per video medians: japan 0.05, lottery 0.03, memory 0.0, tickets 0.085, **railroads 0.0 with p90 0.28 (23 translation events; the rush at 9.9-10.5 s has real smear)**. Looked at full-res crops of japan f67 (221 px/frame, 20 %W: the button hatch and outlines are crisp; the far character is defocused, not smeared), f754 (zoom 9%/frame, crisp mailbox), f1336. Conclusion: no shutter blur on whips (agrees with CAMERA_CURVES 0.02); the soft look is defocus and exposure wash. Use <= 1-2 subframes, never a long shutter, except an optional light smear on a blurred forward rush link (railroads style).
- Speed split: use the translation and zoom numbers of section 4 separately; do not use the combined "edge speed" of the first pass.

## 10. Reconciliation with the other two studies
- **EDITING.md** (0-13% hard cuts, 73-83% dissolves, camera-move links 4-27%): agree. My detector's 0 hard cuts versus their 13% on japan is a label difference on exactly two frames: japan f36 (1.20 s) and f64 (2.13 s). Settled by looking at frames 34-37 and 62-71: in both, the room, the hammer and the impact lines continue, but the camera position jumps in one frame (button x1.3 larger, +100 px) on the impact beat: a 1-frame jump cut inside one take (same place, same action). Counting those 2 gives 2 of 16 = 13% (their figure). My dissolve share 88-96% vs their 73-83% differs because they count fast camera-through links as edges: memory f24 (0.8 s, push + tilt onto the ticket: same scene) is NOT an edge; memory f471 (flare) I count as a dissolve through white; lottery f1627/f1716 (hat/body passing the lens) I count as an occlusion wipe / ignore the second (same scene). Links: mine 6 of 83 (7%), theirs 4-27%.
- **CAMERA_CURVES.md** (39 fast events per 196 s, shutter 0.02): I reproduced their count with their definition on my tracker (v_img > 3.5 %W/f for >= 4 frames): **37 in the three references (japan 15, lottery 11, memory 11), 70 in the five videos (railroads 27)**. My "whip" class is stricter (translation >= 60 px/frame, 21 moves in five videos, 13 in the three). Where: **27% of the fast events (10 of 37 in the three references; 14 of 70 in the five) are within 0.4 s of a transition, 73% are inside a take**: whips are mainly inside takes, as they said; only about a quarter sit on a boundary. Blur: agree (0.02 median).
- Dolly vs zoom: they could not separate; section 5 gives the first vanishing-point numbers (zoom fraction 0.32).

## 11. Rules for our episode (do / don't)
DO
1. Plan 15-18 takes in 60 s; 2-3 long takes (4-10 s); none under 0.6 s; median 2.8 s.
2. Join takes with 0.3 s (9 frame) cross-dissolves (0.2-0.4 s) with the camera moving through them; use a prop/graphic anchor (button, clock, framed picture) for ~1 in 10; 1 occlusion/prop wipe per minute at most.
3. Every take starts moving within 0.25 s of the boundary; ends in a hold with 1-2%/s creep. 1.5 moves per take, main move 1.3 s (0.4-3 s).
4. Default move: push-in x1.4 (x1.1-x2.5), ease-out; ~4 pull-outs/min; 2 orbit/arc moves/min (35-50 deg, 2-3 s); 4 whip-speed moves/min (translation 5-20 %W/frame, crisp, with a defocus shift).
5. Build 3D parallax: near foreground (desk edge, floor, silhouette) and far background; fov constant 75-85 deg for worlds, 45-55 deg for counter/talking scenes; dolly rather than zoom (fov narrows <= 15% on a push).
6. Follow walkers with a 0-4 frame lag, subject within +-15% W of centre, camera displacement ~90% of the walker's travel; lead room only on approach shots.
7. DoF: deep focus by default (78% of shots); shallow background blur (5 px sigma at 1080, up to 18 in vignetted CUs) for ~1 shot in 5; ~1 rack in 12 shots, always during a camera move or take start (0.3-1.2 s).
8. Roll 3-10 deg on a quarter of the moves.
DON'T: hard-cut; hold dead static (the longest quiet hold is lottery's 10.8 s staged wide, which still arcs 4 s); use constant-speed pans; add motion blur to whips; add a long follow lag; use more than ~7 shots/10 s.

## 12. Control and draft checks
`python3 scripts/motion/shot_catalogue.py clip.mp4 --name n --out n.json --bands /home/user/ws/r13/study/camera_catalogue/ref_bands.json --check` prints PASS/FAIL per rule (22 rules; bands = min..max over the 5 videos +15%).
- **c12_av.mp4** (10 s): 13/22 PASS. FAIL: shots 7.0/10 s (band 1.3-3.7), median shot 1.03 s (2.0-5.5), hard cuts 3.0/10 s (0), transitions 6.0/10 s (1.2-3.6), dissolve share 33% (66-100%), moves 8.0/10 s (2.5-5.7), translation extent 45 px (88-443), no whips (1.6-7/min), orbits 6/min (0-4.9).
- **mt10.mp4** (10.0 s, 60 fps, 600 frames, rendered draft): 10/22 PASS; details and the exact camera-shot changes in section 13.

## 13. MotionTest10 draft: PASS/FAIL and the exact changes
Events seen on frames: occlusion wipe at 1.23 s (ship's instrument passes the lens); one 5.3 s take 1.23-6.57 s (runner, continuous push); **1.43 s of pure white (frames 197-239, luminance 255 on every pixel)**, hard cut into it at 6.57 s and hard cut out at 7.97 s; captain close-up 8.0-10 s.
| rule | mt10 | band | |
|---|---|---|---|
| shots per 10 s | 4.0 | 1.3-3.7 | FAIL (the white counts as a shot) |
| median shot length | 1.72 s | 2.0-5.5 | FAIL |
| hard cuts per 10 s | 2.0 | 0 | FAIL |
| dissolves | 0, median length 0 s | 0.17-0.41 s | FAIL |
| dissolve share of transitions | 0% | 66-100% | FAIL |
| longest solid-colour run | **1.43 s** | <= 0.4 s | FAIL |
| move types present | 3 (pan/truck left, orbit/arc, pan/truck right) | 5-9 | FAIL |
| share push-in / non-zoom | 0% / 100% | 19-59% / 18-77% | FAIL |
| whip-speed moves per min | 0 | 1.6-7 | FAIL |
| orbit/arc per min | 6 | 0-4.9 | FAIL |
| shots with a move | 75% | 78-100% | FAIL (the white shot) |
| transitions/10 s, moves/10 s, time in move 82%, move length 1.9 s, translation extent 337 px, zoom extent 0.36, peak translation 3.3 %W/f, peak zoom 1.06 %/f, parallax 67%, first move <0.6 s, move share | 3.0, 3.0, ... | within bands | PASS (10 of 22) |
Exact changes: (1) delete the white hold (frames 197-239): replace the two hard cuts by ONE 0.3 s (9 frame) cross-dissolve from the runner take to the captain take with both cameras moving (end the runner take at 6.5 s mid-move; start the captain with an ease-out push already at 80% of its speed); (2) the captain close-up 8-10 s is a 2 s 'pan/truck right' - make it a push-in x1.3 (ease-out, 1.3 s) + 0.5 s hold with 1-2%/s creep; (3) the runner take 1.23-6.57 s is ONE 5.2 s orbit/arc+roll move (peak 4.5 %W/frame, image growth x1.9) with no hold: split it into a 1.3 s push-in x1.4 on the runner, then a 1.5-2 s orbit/arc of 35 deg, then a hold with 1-2%/s creep until the dissolve (the refs' median move is 1.3 s, p90 3.0 s, and 1.5 moves per take), and put a whip-speed tilt (>= 60 px/frame, crisp) on the instrument pass at 1.2 s (the first 1.1 s is a 'pan/truck left+roll' move at 3.3 %W/frame, fine); (4) keep the occlusion wipe at 1.23 s (allowed: 0.6/min), (5) fov: runner shot should be 75-85 deg, the captain close-up 45-55 deg.

## 14. Shot recipe for a 60 s Short
Counts for 60 s: **16 shots** (14-20), **15 transitions**: 14 cross-dissolves (0.2-0.4 s, 9 frames) of which 1-2 are match dissolves on a prop, + 1 wipe (occlusion/prop-wipe), 0 hard cuts.
Durations (s): 3 x 1.0-1.8, 5 x 1.9-2.8, 4 x 2.9-4.5, 2 x 4.6-7, 1 x 8-11 (the payoff/closing take; a long take is the staged wide or a continuous walk-and-talk).
Move mix for the 60 s (25 moves): 11 push-ins (x1.1-x2.5, 0.4-3 s, ease-out), 4 pull-outs/reveals, 4 whip-speed tilts/crash-zooms (inside takes, crisp, with a focus shift), 2 orbit/arcs (35-50 deg), 2 diagonal truck+tilts, 2 pans/trucks (follow or scan), 1 crane/tilt; roll 3-10 deg on 6 of them. 14 of 16 takes have a move in their first 0.6 s; every take ends in a hold (>= 0.4 s) with creep; ~10 takes are >= 50% hold.
Size mix (first framing per take): MS 37%, WS 20%, CU 16%, MCU 14%, ECU 12%; open a scene WS/MS, push to MCU/CU on the line that carries the beat, ECU only on props (ticket, button, phone, clock).
Lens: worlds 75-85 deg vertical (20-24 mm eq.); counter/talking scenes 45-55 deg (35-45 mm eq.); ~1/5 of shots shallow-DoF (background blur sigma 5 px at 1080, up to 18).
Follow shots: 3-4 of the 16 follow a character (walker/rider/boss): camera lag 0-4 frames behind the subject, the subject within +-15% of the centre, camera covers ~90% of the subject's travel; approach shots (character toward the camera) get lead room 10-30% W and a camera that backs away (dolly +0.5-1.5 m). Other characters leave the frame without being followed.
One take per minute is a long continuous move (railroads: a 9.9 s flight through three locations), the rest are 2-3 s.
