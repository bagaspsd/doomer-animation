# QA: how to judge a 5-10 s test clip (and the full film)

## 1. Run the machine judge (30 s for a test clip)
```
source env.sh   # not needed for QA; python = the reverse-video venv
PY=/root/.claude/skills/reverse-video/.venv/bin/python
$PY scripts/qa/score.py out/x/test.mp4 --stems out/x/audio_stems --words src/films/x/words.json --out out/x/qa
```
Read `qa/metrics.png` (dot = ours, green bar = the five references), `qa/sheet.png` (our frames beside the nearest reference frames) and the
"Tier-A FAILs" list at the bottom of the console output. Exit code 0/1/2 = PASS/WARN/FAIL.
Clips under 20 s: rate metrics (cuts/min, median shot, hits/min, bed level) are demoted to tier B because 8 s is too short to measure them.
`--loo <ref id>` recomputes the bands without that reference (used for calibration). Metric list and bands: teardown/reference_spec.json.

Verdict rule: weighted score (tier A x2, tier B x1; PASS 1, WARN 0.5, FAIL 0). PASS = score >= 80 and <= 1 tier-A FAIL; WARN = score >= 60 and <= 3 tier-A FAILs; else FAIL.
A PASS means "statistically inside the reference distribution". It does NOT mean "looks good": always do the human checklist.

## 2. Human checklist (director, every test clip; ANY "no" in 1-6 = not shippable)
Play the clip at full size on a phone-sized window, once with sound, once muted, once frame-stepping a cut.
1. Is every shot a *set*? Count layers in the middle shot: foreground prop, subject, mid-ground, background. Fewer than 4 distinguishable depth layers = no.
2. Is the background visibly out of focus (or atmospherically hazed) in at least 2 of 3 shots? An all-sharp frame is the old look = no.
3. Is there one dominant coloured key light with a rim/edge light and a shadow side? Even, shadowless lighting on every surface = no.
4. Pause on 3 random frames: can you see material texture (grain, brush strokes, brick/wood/stone detail) inside surfaces, not just flat fills with outline? Flat fill = no.
5. Does the camera move in EVERY shot (push, pull, orbit, drift, handheld)? A locked shot longer than 0.7 s = no, unless the gag needs it.
6. Cut cadence: tap along; a cut should land about every 1.0-2.0 s, mostly on a word start. Any shot over ~4 s needs visible camera/character action the whole time.
7. Characters are the client's (pill eyes, thick #111 outline, correct colours), small in the set (head about 8-30 % of frame width; huge only for a deliberate reaction close-up), acting (squash, anticipation, blink), never frozen.
8. Captions: bold white with black outline, one or two words, vertical centre about 0.70 of frame height, popping in on the word.
9. Sound: bed is audible but clearly under the voice (about 22 dB below it, not 14), 60-100 hits per minute, no constant hi-hat/arp clutter; peak not clipping.
10. Mute test: does the picture alone tell the story and feel "expensive"? Put the sheet.png next to the reference frames: could you tell which is which? If yes = not good enough.

## 3. What the numbers can and cannot tell you
Reliable: cut rate / shot lengths, flatness (flat_dom_pct, untextured_frac, interior_texture), colour count, caption position, loudness, bed-to-voice level.
Weak proxies: blur_frac (defocus), head_* (character size: simple blob detector, misses big close-up heads), hits_per_min (counts hi-hats too), cuts_with_sfx_pct (refs sit near chance, so it is not a target).
Blind to: lighting quality, volumetrics, rim light, composition, comedy timing, animation quality. Those are on the human checklist.
