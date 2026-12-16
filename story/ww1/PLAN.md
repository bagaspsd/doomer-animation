# WW1 episode: "What If Franz Ferdinand's Driver Never Took That Wrong Turn?" (60 s, 58.04 s narration)
Narration: public/ww1/voice.mp3 (the user's own voice, the ONLY audio). Word times: story/ww1_words.json ({w,s,e}). 9:16 1080x1920 @ 60 fps, software GL.
Work dir: /home/user/doomer-animation (node_modules is a symlink to /home/user/coup-short/node_modules; `source env.sh` first; render/stills ONLY through `/home/user/ws/r13/slot.sh <cmd>`, max 3 at once across all agents).
NOTHING is rendered as video yet. Only PNG stills (node scripts/stills.mjs <frames> --id <comp> --nocaps --out <dir>) until the user approves keyframes.

## Scenes and narration times (seconds)
S1 2026 HOOK 0.0-7.2: "Do you know one wrong turn in 1914 literally built the world you live in today? Let's rewind." Time Traveler (White Wojak, modern jacket, glowing wristwatch) in his 2026 room taps the watch at "rewind" (6.1-7.0) -> a time portal opens (3D glowing ring/vortex) -> dissolve into 1914.
S2 REAL 1914 7.4-26.0: "In June 1914, Archduke Franz Ferdinand was riding through Sarajevo (11.6) when his driver took a wrong turn (13.2-14.2) and stalled right in front of an assassin (16.3). Two shots later (17.5), Europe exploded into World War One (20.5), which triggered World War Two (22.2), the Cold War, and every border on your map (25.1)."
   - open-top vintage car (Franz Ferdinand in blue tunic + feathered hat, Driver in cap/goggles) rolls down a cobblestone street, stalls outside a cafe next to Gavrilo Princip (flat cap, wool coat). Two gun-shots = physical muzzle flash/smoke, no icons.
   - from ~18.5 transition (dissolve/whip) to a 3D MAP TABLE of Europe; dominoes topple across Europe in a chain (physical, deterministic function of t).
S3 ALTERNATE 1914 26.0-46.9: "Now flip the wheel (26.1-27.2). What if the driver never made that mistake? The motorcade speeds past the cafe (30.4-32.5), leaving the assassin staring at an empty street (34.7). No assassination means no World War One (35.8-38.2). Without that war, empires like Austria-Hungary never collapse (42.0), Hitler never rises to power (43.6), and the nuclear arms race never happens (46.4)."
   - Time Traveler spins a wooden street sign (physical signpost) so the motorcade goes straight past; Princip stares at the empty street.
   - map table: dominoes stay standing, miniature rockets stay unlaunched (on pads), imperial crowns stay on the countries of Europe (Austria-Hungary, Germany, Russia, Ottoman...).
S4 ALTERED 2026 47.5-58.04: "Back in 2026, there are no Cold War space rockets, no GPS satellites (51.4), and kings still rule half of Europe (54.5). One missed turn changed everything (57.0)." Wojak zaps back into his 2026 room: his phone (physical prop) shows no GPS signal (map app with a crossed-out pin drawn ON the phone screen texture), framed royal portraits hang on the wall.

## Look rules (from .claude/skills/short-motion-basics/SKILL.md, docs/motion/*): READ THE SKILL FIRST
- 2D characters drawn from scratch (Canvas2D vector, src/engine/char/scratch*.ts + src/engine/stumble.ts billboards). White Wojak = ONLY the Time Traveler Host. Every historical figure is a customized Gray NPC; compare to references/characters/gray_npc_sheet.png and white_wojak_sheet.png (turnaround sheets) strictly.
- Every symbol is a physical 3D object (signposts, newspapers, phone screens, portraits, crowns, dominoes, rockets). NO floating 2D icons, NO flat text overlays, NO clip-art, NO red-X icons, NO confetti/coloured blocks.
- Camera: slow push-ins, tracking pans, crane rises, whip pans (docs/motion/CAMERA_CATALOGUE.md, src/engine/kit/camera_ref.ts, motion.ts). Characters: held still + breathing, 4-frame eased kicks, damped springs, no pose snaps, no clipping.
- Cel-shaded Core look (ink #1d1626, 2-4 tone bands), same engine post stack as titanic2.
## QA gate (strict): the lead re-checks at full resolution. No excuses accepted; loop until it matches the references 100 %.
