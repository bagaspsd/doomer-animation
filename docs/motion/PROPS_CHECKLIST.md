# PROPS / WORLD CHECKLIST (apply to any frame or 10 s clip; every answer must be YES; one NO = fix before render)
Numbers come from docs/motion/WORLD_LOOK.md (measured on full-res frames of japan, memory, lottery; railroads/tickets agree on principles). (N) = run `python3 scripts/motion/look_metrics.py X` / `look_gate.py check X.mp4` with the venv python (cv2).

## A. World
1. [ ] The frame is a bounded PLACE (floor + wall/horizon + ceiling/sky) with a visible light source?
2. [ ] Wide shot: >= 25 distinct objects; medium >= 6; close-up: blurred but recognisable colour shapes of >= 3 objects behind? (N) n_objects window median 2.4-24 (refs 7.5-16).
3. [ ] Floor and wall carry a repeating texture (tiles, bricks, planks, checker) that gives scale?
4. [ ] Props sized to characters (door ~2.3 head heights, desk at chest, chair at knee)?
5. [ ] >= 3 depth planes; strong wide-angle perspective?
6. [ ] A foreground framing element (desk front, chair back, black arm, hat brim, glass pane, door frame, clipped second character) in about half of the shots (reference: 45 % of shots, 52 % of screen time; japan 59 %, memory 36 %, lottery 35 %)?

## B. Every symbol is a physical object
7. [ ] No icon, emoji, arrow, badge, ring, block or 3D logo floats in empty space?
8. [ ] Every number/word is on a sign, plaque, label, screen, newspaper, gauge, counter, calendar, ledger, ticket, map, badge, mug or taped paper? (caption excepted)
9. [ ] Every coloured block is a recognisable object with a surface detail?
10. [ ] Data/emphasis is carried by an object (gauge, counter, ledger, two labelled boards, pull-station, map with pins)?
11. [ ] No confetti/particles unless place-specific (rain, dust in a shaft, terrazzo flecks, fireworks over water)?
12. [ ] Charts are mounted on a real surface with ink and shadow?

## C. Ink (px at 1080 wide)
13. [ ] Ink colour is dark violet-brown ~ (29,22,38) = #1d1626, NOT pure black (refs: R 27-44, G 19-27, B 32-39)?
14. [ ] Character limbs 19-20 px ridge (22-25 px visible); head outline 8-15 px median, varying 5-25 px around the head (thicker on the shadow side)?
15. [ ] Props that matter 4-9 px; architecture 2-5 px, dead straight; bricks/tiles tinted lines only?
16. [ ] Every object has a closed intentional silhouette line (no random facet lines)?
17. [ ] (N) ink_thick share 0.06-0.35, ink_mid 0.14-0.34, ink_thin 0.38-0.77, outline_p90 9-18, bare_edge_frac <= 0.59 (objects without ink), ink_cov 0.028-0.083 (window medians)?

## D. Shading and colour
18. [ ] Walls and floors = ONE flat tone plus a soft light gradient or one lit second tone (1-2 steps of >= 6 L); props 2-4 tones; no smooth gradient on objects?
19. [ ] Shadow tone is a cooler/violet darker version of the base (shadow hue shift -15..-85)?
20. [ ] Specular is a graphic sparkle line, not a smooth highlight?
21. [ ] Hard warm light patch / stripe shadows where there is a window or blinds (patch: luma x1.1-1.17, saturation +0.3; blinds stripes ~64 deg from vertical, period ~170 px, alpha ~0.08)?
22. [ ] <= 2 saturated hue families plus neutrals?
23. [ ] (N) sat_mean 0.33-0.64 (<= 0.61 defect limit), rms_contrast 37-73, flat_frac 0.58-0.86, tone_colors90 43-105, grain_std (mp4) <= 0.46?
24. [ ] Lamps/windows have glow: r50 ~ 90-180 px, r10 ~ 150-290 px from the lamp edge, +55-100 luma at the edge?
25. [ ] Vignette comes from rendered light pools; any post vignette is weak (k <= 0.1 on Y = Y0(1-k r^2)); corners differ per surface (refs k 0.07-0.13, ours 0.21)?

## E. Character integration
26. [ ] Character lit by the room light (warm key side, cool shadow side)?
27. [ ] Rim light 15-32 px wide on the key side on about 1 head in 3 (refs 25-50 %)?
28. [ ] NO contact-shadow ellipse (the references have none: measured 11 foot points); ground by perspective, floor texture, or reflections on wet floors?
29. [ ] Character stands on the floor plane, not floating over sea/sky?

## F. Depth
30. [ ] Defocus sigma 5-7 px (<= 10) at 1080 wide on close-up backgrounds; share of blurred strong edges per frame <= 0.45 (refs 0.24-0.42; ours 0.66)?
31. [ ] Sharp edges sigma ~1.1 px (all rendered at the same sharpness)?
32. [ ] Atmospheric haze only outdoors in depth?

## G. Clip-level
33. [ ] No flat/blank frames (rms contrast < 5) in more than 2 % of the frames (mt10 fails this: 1.43 s of white at 6.57-8.0 s)?
34. [ ] (N) look_gate.py check: fewer than 3 of 6 defect tests triggered per 10 s window?
