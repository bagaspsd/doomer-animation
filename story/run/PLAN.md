# Run episode: "The Tiny Indonesian Island Worth More Than New York" (62.12 s)
Narration: public/run/voice_t.mp3 (user's own ElevenLabs voice, silence-trimmed; the ONLY audio, no TTS). Words: story/run_words.json ({w,s,e}). 9:16 1080x1920 @60 fps, software GL (source env.sh; stills/renders ONLY via /home/user/ws/r13/slot.sh). Comp id 'RunEpisode', film dir src/films/run/, registered in src/films/index.ts, 62.12*60 = 3727 frames.
Tone: PLAYFUL and FUNNY (exaggerated NPC reactions, comic timing, silly crowding). Not dark.
Template to copy structure from: src/films/ww1/* (cast.ts, room*.ts, maptable.ts, street*.ts, film_ww1.ts) and docs in /home/user/ws/ww1/handoff/*.md. READ .claude/skills/short-motion-basics/SKILL.md and docs/motion/* FIRST. Gray NPC reference: references/characters/gray_npc_sheet.png; White Wojak: references/characters/white_wojak_sheet.png.

## Cast (strict)
- White Wojak = ONLY the Time Traveler Host (modern teal puffer jacket, glowing wristwatch) - reuse ww1 cast.ts Time Traveler.
- Dutch Negotiator = customised Gray NPC: tall buckled black hat, white lace collar, black/dark doublet, smug grin.
- British Negotiator = customised Gray NPC: curly powdered white wig, red coat with gold buttons, monocle.
- Manhattan bored NPC = plain Gray NPC (straw hat optional), squinting.
Same drawing standard as the ww1 cast (Canvas2D vector from scratch, smooth springs, idle breathing, hard blinks, zero pose snaps/clipping).

## Scenes (audio-driven, seconds)
S1 HOOK 0-6.4: "Did you know one tiny island in Indonesia was literally worth more than New York City? Let's rewind (5.88-6.4)". 2026 room (ww1 room.ts normal variant). Time Traveler holds a nutmeg seed (3D prop in his hand) and a tiny Statue of Liberty figurine (3D), pointing/showing at 'tiny island' (1.06) and 'New York City' (4.68-5.1); taps glowing watch at 'rewind' (6.12) -> portal -> dissolve.
S2 REAL 1667 6.4-30.5: candlelit wooden treaty hall (3D: candles, panelled walls, chandelier, map table, parchment contract, quill, wax stamp). 'The Dutch owned a muddy little trading village called New Amsterdam' (8.5-12.4): Dutch NPC slides the muddy tiny Manhattan model across the table. 'British owned Run' (14.34-15.2): British slides golden sparkling Run island model. 'nutmeg worth more than gold' (20.2-21.7): nutmeg + gold coin on the table. 'signed the Treaty of Breda' (24.2-25.3): both sign. 'traded' (25.76): the models swap sides, STAMP lands. 'Dutch walked out grinning like geniuses' (26.3-28.7): Dutch NPC smug grin, holds Run island up; 'tiny spice island' (29.2-30.4). 
S3 THE FLIP 30.5-36.4: 'Now flip the contract' (30.78-31.7): contract page flips on the table. 'What if they swapped the paperwork by mistake' (32.04-34.0): Time Traveler pops in behind the table (portal puff), quietly swaps the two island models right before the stamp lands; 'gave the British Run instead' (34.5-35.9): stamp lands on swapped deal, both NPCs FREEZE in comic shock (eyes wide, held pose with tiny breathing).
S4 PAYOFF 36.4-62.12: 'Fast forward to 2026' (36.4-38.0): short whoosh. 'The British went all in on their prized tropical trophy' (38.44-41.4). CRANE REVEAL over tiny tropical Pulau Run (turquoise water, coral reefs, palms) hilariously packed: Empire State Building (44.4-45.6), glowing Wall Street billboards (45.96-47.6, physical emissive 3D billboards on posts, text on them ok as part of the sign: 'WALL ST' etc), yellow fishing boats stuck in water traffic (47.9-49.9), Statue of Liberty holding a giant golden nutmeg above bright blue coral water (50.04-55.5). WHIP PAN at 'Meanwhile' (55.8) to rural Manhattan: dirt paths, nutmeg trees, grazing cows (59.0-60.5), one bored Gray NPC squinting beside a wooden 'NO SIGNAL' sign (60.9-62.12 'zero Wi-Fi'). Hold last shot until 62.12 with gentle push-in.

## Look rules
- Every symbol is a physical 3D object. NO floating 2D icons, NO flat text overlays, NO clip-art. Allowed text: word-by-word captions (engine), text physically on signs/billboards/contract.
- Camera: slow push-ins, tracking pans, crane rises, whip pans (camera_ref.ts/motion.ts, docs/motion/CAMERA_CATALOGUE.md). ~3 shots per 10 s, 0.28 s dissolves, whips inside dissolves.
- Cel-shaded Core look as WW1. Everything a pure function of t. <=2 parallel render workers. No video until the user approves PNG keyframes.
## QA gate: lead re-checks at full res; no excuses, loop until it matches the reference quality 100 %.
