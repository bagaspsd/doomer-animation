# Countryballs Beat-Sync 2D Engine Rules

## Core Mandates
1. **Pure 2D Vector/Canvas Look:** Build animations in crisp HTML5 Canvas 2D (rendered headless frame-by-frame via Playwright/Chromium and encoded with FFmpeg at 1080x1920, 60fps). No sloppy 3D meshes, no broken anatomy, no stamped textures.
2. **User-Provided Music ONLY:** NEVER synthesize or generate BGM using Web Audio or Python. The user places their own track at `assets/audio/music.mp3`. Before writing any scene timing, run `python3 scripts/analyze_beats.py assets/audio/music.mp3 config/beats.json` and lock every bounce, flash, clash, cut, and power-up drop to `config/beats.json`.
3. **Separate SFX Allowed:** Subtle impact SFX (sword clang, whoosh, pop, slap, camera shutter) may be layered on top of the user's music at beat-locked collision timestamps.
4. **Strict PNG-First QA Gate:** NEVER render the final MP4 until the user approves the PNG preview contact sheet / keyframes.
5. **Zero-Excuse 100% Reference Match Loop:** Do not accept any subagent excuse, workaround, or explanation for why a frame, outline thickness, flag curvature, eye expression, or motion smear does not 100 percent match the Vioball reference quality. Reject immediately, name the exact flaw, and loop until it matches 100 percent.

## Visual Craft Standards (Vioball Style)
- **Uniform black ink outlines = 3.82 % of the ball diameter** (about 10 px on a 262 px ball at 1080 width, scales with zoom, no taper; measured from the references, NOT 6-8 px). Eyes 0.75x, hats 0.8x, details 0.55x, weapons 0.42x of that. Balls are 24.3 % of the frame width (see `docs/VIOBALL_STUDY.md`).
- **Flag mapping:** Crisp vector flags warped smoothly across the sphere with a subtle 3D cel-shading crescent on the bottom-right and a clean oval ground shadow underneath.
- **Expressive eyes only:** White filled shapes with thick black outlines (neutral circles, angry tilted slits, smug half-lids, shocked wide ovals, `> <` impact squints). No mouths, no pupils, no limbs.
- **Snappy 2D physics (measured):** anticipation before attacks, area-preserving squash-and-stretch (knock-back 1.43 x 0.71, landing 1.20 x 0.86), **NO default hit-stop (the references have none)**: an impact is a 1-frame flash (<= 0.6 opacity on the victim) + 6-11 % punch + camera punch + whip + 6-10 spark slivers + dust pair (NO big concentric ring circles); thin tapered curved slash crescents (never white cones); **radial speedlines ONLY on the 1.0-1.3 s title card**; the dark power-up overlay is rgba(4,8,20,0.64) with an 11-frame ramp; hero land recolours by a hard swap (no glow, no neon).
- **Map:** flat slate `#4B597E` ocean + flat pastels, 2.1 px coast / 2.6 px border ink constant in screen px with hand-wobble smoothing, era recolour, one coherent regional view with a travelling camera (never teleport characters, never rotate the camera).
- **QA is a side-by-side loop:** `node scripts/cmp3.mjs` -> `out/cmp3/pair_*.png` (real Vioball frame LEFT, ours RIGHT at 1:1), mismatch list per round in `out/cmp3/mismatches_round_N.md`, fix, repeat; no MP4 before the user approves the PNGs.
- **Mandatory Outro:** plum-tinted monochrome split (3-frame desaturation, white divider growing upward, 1.67 s) displaying `SUBSCRIBE` on the left and `LIKE` with thumbs-up icon on the right (`CB2.ui.outro`).
- **Beat sync:** event times on the 30 fps grid; structural events (card cut, silence gap, first drop hit, dark ramp, outro) locked to `config/beats.json`; ordinary hits 0-3 frames after the kick (the references are not metronome-tight).
