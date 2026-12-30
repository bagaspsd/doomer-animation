---
name: countryballs-beat-sync
description: Reusable 2D Countryballs animation engine synced to user-provided phonk/EDM tracks via beats.json. Supports Skit Action (Vioball Malaysia/Italy format), Remove-Color flag quiz, One More Game beat-sync, and Mirror Flag gag modes.
---
# Countryballs Beat-Sync Engine Skill

## Supported Modes
1. **skit_action (Primary, 35-42s):** Comment screenshot hook + iconic local props -> 3 historical rivals arrive -> darkening power-up transformation with traditional headgear/weapon + radial speedlines -> beat-drop fight montage snapped to `beats.json` -> bandaged rivals apologize -> funny secondary country punchline -> B&W split-screen `SUBSCRIBE | LIKE`.
2. **remove_color (Trend, 25-32s):** Top flag card + bottom ball + cursor clicking `[No] [Yes]` UI popup. Each beat strips a target color and morphs into matching countries.
3. **one_more_game (Meme Loop, 20-26s):** Split dual-color background, boss ball vs rapid-cycling challengers on every beat, 1 comedic twist mid-video, coalition rush climax, B&W `SUBSCRIBE | LIKE`.
4. **mirror_flag (No-VO Gag, 15-20s):** Smooth glide past an antique mirror reflecting each country's look-alike flag twin.

## Mandatory Build Loop
1. Run `python3 scripts/analyze_beats.py assets/audio/music.mp3 config/beats.json`.
2. Read `config/beats.json` to map:
   - `intro_window`: from `0.0s` to `drop_time - 2.0s` (hook + rivals)
   - `powerup_window`: from `drop_time - 2.0s` to `drop_time` (dramatic darkening + transformation)
   - `drop_window`: from `drop_time` onward (every clash/swap locked to `impact_peaks` / `beat_times`)
   - `outro_beat`: final strong beat -> B&W split-screen `SUBSCRIBE | LIKE`.
3. Render PNG preview keyframes at every major beat (hook, rivals, power-up, clash, aftermath, punchline, outro).
4. Visually inspect every PNG against `config/style_guide.json` and the reference videos. Loop until spotless.
5. Present PNGs for user approval BEFORE rendering MP4.
