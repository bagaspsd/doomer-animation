# Countryballs Beat-Sync 2D Engine Rules

## Core Mandates
1. **Pure 2D Vector/Canvas Look:** Build animations in crisp HTML5 Canvas 2D (rendered headless frame-by-frame via Playwright/Chromium and encoded with FFmpeg at 1080x1920, 60fps). No sloppy 3D meshes, no broken anatomy, no stamped textures.
2. **User-Provided Music ONLY:** NEVER synthesize or generate BGM using Web Audio or Python. The user places their own track at `assets/audio/music.mp3`. Before writing any scene timing, run `python3 scripts/analyze_beats.py assets/audio/music.mp3 config/beats.json` and lock every bounce, flash, clash, cut, and power-up drop to `config/beats.json`.
3. **Separate SFX Allowed:** Subtle impact SFX (sword clang, whoosh, pop, slap, camera shutter) may be layered on top of the user's music at beat-locked collision timestamps.
4. **Strict PNG-First QA Gate:** NEVER render the final MP4 until the user approves the PNG preview contact sheet / keyframes.
5. **Zero-Excuse 100% Reference Match Loop:** Do not accept any subagent excuse, workaround, or explanation for why a frame, outline thickness, flag curvature, eye expression, or motion smear does not 100 percent match the Vioball reference quality. Reject immediately, name the exact flaw, and loop until it matches 100 percent.

## Visual Craft Standards (Vioball Style)
- **Uniform thick black ink outlines** (`6px-8px` at 1080px width) on countryballs, eyes, hats, weapons, and map crack lines.
- **Flag mapping:** Crisp vector flags warped smoothly across the sphere with a subtle 3D cel-shading crescent on the bottom-right and a clean oval ground shadow underneath.
- **Expressive eyes only:** White filled shapes with thick black outlines (neutral circles, angry tilted slits, smug half-lids, shocked wide ovals, `> <` impact squints). No mouths, no pupils, no limbs.
- **Snappy 2D physics:** Anticipation before attacks, extreme squash-and-stretch on landings and hits, 2-3 frame hit-stop freeze on clashes, smear/motion-blur arcs on sword swings, radial speedlines on power-ups, micro camera shake on bass drops, and active territory glow highlights on the map below.
- **Mandatory Outro:** Split-screen monochrome black-and-white final beat displaying `SUBSCRIBE` on the left and `LIKE` with thumbs-up icon on the right.
