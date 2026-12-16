# Pacing teardown of the five reference shorts (jar, japan, cashier, tickets, memory)

Machine-readable version: `teardown/pacing_spec.json`. Evidence: `/home/user/ws/handoff/r8_pacing/evidence/`.
Everything marked (est.) is my reading of contact sheets, not a measurement.

## 0. Warning: measure.py's cut numbers are wrong for this channel
measure.py says jar has 18 shots / 15.7 cuts/min with a 13 s shot. It only sees hard cuts; this channel edits with short
cross-dissolves and jump cuts. A 13 s "shot" contains 5+ edits. I wrote my own detector (colour-histogram distance over +-4
frames, grey pixel distance, per-frame diff; candidates verified frame-pair by frame-pair on four contact sheets, see
`cuts_verification_*.jpg`). Precision about 80-85 % (fast push-ins fire it), recall about 85-90 %. True rates sit between my
"strict" and "loose" numbers, +-15 %.

## 1. Cut cadence (pooled, 5 videos, 307 s)
| | loose (S>=0.25) | strict (S>=0.30) | Titanic final today |
|---|---|---|---|
| cuts/min | 32.9 | 29.4 | 22.6 |
| mean shot | 1.77 s | 1.98 s | 2.54 s |
| median | 1.33 s | 1.45 s | 2.03 s |
| p10 / p90 | 0.50 / 3.48 | 0.50 / 4.01 | 0.71 / 5.03 |
| under 1 s | 39 % | 32 % | 24 % |
| over 3 s | 15 % | 20 % | n/a |
Per video (loose): jar 30.5/min, japan 41.7, cashier 31.2, tickets 31.3, memory 30.8 (japan is the fastest). Shot length is
roughly lognormal (median 1.33 s, sigma 0.78, CV ~0.9): lots of 0.4-1 s shots, a tail of 3-11 s shots.
The detector also finds 12-20 % "jump" edits (same set, re-framed) which I count as cuts.

**Transitions.** About 78 % are short cross-dissolves (median 4 frames = 0.13 s, range 1-11 frames, centred on the cut), 12-20 % jump
cuts / snap zooms, <= 5 % hard cuts. Our Titanic final has 23 hard cuts out of 24: that is the single biggest editing difference.
The voice never stops, so there are no J/L cuts to speak of; the picture just changes under continuous speech.

## 2. How cuts relate to words
* Cut within 0.12 s of a word start: 70-83 %. BUT random times score 69-76 % (a word starts every 0.27 s at ~220 wpm). So this is
  not a discriminating rule. We still snap to word starts (a cut inside a word looks wrong).
* Cut within 0.25 s of a sentence start: 42/26/13/24/12 % against 17/13/8/12/9 % for random times: 1.3-2.4x chance (mean 1.9x).
  Real but not strict: only about a quarter of cuts are on sentence starts, because there are ~22 sentences/min and ~33 cuts/min.
* Cuts rarely sit in front of an article/preposition (22-37 % vs 31-38 % of all words): weak.
* No preference for pauses (cuts inside 0.25 s+ pauses: 2/13, 5/17, 3/16, 2/7, 0/6).
* VO starts at 0.00 s; the picture ends 0.1-0.45 s after the last word. No intro, no end card.
* Speech 209-228 wpm, almost no silence (98 % talking).

## 3. Beat structure (est.)
Hook (first sentence, 3-5 s: the surprising claim over a macro/medium of the hero object, 3-5 cuts in the first 5 s, first cut at
0.1-1.5 s) -> setup (to 25-30 %: the world, wide establishing shots) -> escalation (to ~80 %: 3-5 steps of 6-12 s, each a new
location or prop, each opens on a wide + dissolve) -> twist (75-85 %: "In walks the guy from the store", "he's gone", "the palace
was a pile of rubble", "he sells it anyway") -> payoff (last 15-20 %; "You see," is the pivot phrase in 4 of 5: jar 7 s and memory 3 s as setup pivots, japan 49 s and cashier 44 s before the payoff) -> stop on the last word.
Cut density by tenth, pooled (mean 1): 1.34 0.85 1.14 0.97 1.05 0.65 1.06 1.08 1.05 0.80: the hook is the densest, 50-60 % a lull.
Per-video motion energy disagrees; no usable ramp. Per-video beat tables are in the json.

## 4. Shot grammar (est.; ~80 shots tallied by eye)
Size mix wide 30 / medium 30 / close 20 / macro 20 %. Each shot shows a LITERAL noun from the phrase spoken. A new location opens with
a wide. Long shots (4-13 s) are wide/medium with character action; macro inserts and reaction closes are 0.4-1.9 s. Never the same
size twice in a row (except across a jump cut). The camera is never static. All graphics are in-world props (calendar page flips,
phone UI, ticket, counter, gauge, sign): no overlay HUD, lower third or logo in ~120 reviewed frames.

## 5. Visual comedy (est.)
No silence to play with, so timing lives in the picture: characters change expression every 0.25-0.5 s on word beats (smirk ->
worried -> panic with sweat drops and speed lines in jar 3.2-5.0 s), punchline -> reaction shot 0.9-1.5 s, gag shots 1.2-2.0 s,
no smash cuts, no hard-cut punchlines.

## 6. Captions (measured)
On screen 99.9 % of the time, no gaps. Switch exactly on the word (median offset 0.00 s; the old default lead of 0.13 s was wrong).
1-3 words (about 60 % one word, 33 % two, 6 % three; hold 0.27-0.37 s): fast short words ride with a neighbour ("put a", "ball in",
"a dragon's"); never across , . ! ?. Sentence case as spoken, white #FFF in all five (no emphasis colour, no speaker colour), heavy
rounded grotesque (Montserrat ExtraBold-like), outline near-black ~4-5 px + soft shadow, centre y = 0.703-0.705 of the height,
text bbox ~51 px tall, no pop/scale/fade animation (hard swap, checked frame by frame).
Our default now: Inter Black 78 px, stroke 10 (paint-order stroke, ~5 px visible), `y 0.704`, lead 0, `words: 0` = auto grouping.
Side by side: `captions_side_by_side.png` (left reference, right ours).

## 7. Honesty
* Cut detector is mine, not ground truth. The loose/strict range is the uncertainty.
* Shot-size mix, beat boundaries, comedy timings and the "no HUD" statement are from looking, n small.
* Font is a stand-in: the reference face (Montserrat-like) could not be downloaded in this session (GitHub repo access refused).
* The planner reproduces the *statistics*; whether the shots chosen *illustrate the right nouns* needs beat labels from a human or
  a later story-aware step. The planner only has `BeatLabel` for that.
