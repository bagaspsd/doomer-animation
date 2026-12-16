# Audio teardown of the 5 reference shorts (jar, japan, cashier, tickets, memory)

Method: ffmpeg-decoded mix + Demucs `vocals`/`no_vocals` stems (made by measure.py), Whisper word times, cut lists from measure.py; our own
numpy analysis (`scripts/kit_audio/teardown_refs.py`: BS.1770 loudness, octave spectra, bass-note segmentation, ducking by word gaps,
tempo/key) and the free local models AST + CLAP via `listen.py` on the non-voice stem (copies of the work dirs, shared refs untouched).
Numbers per reference in `teardown/audio_spec.json`, per-ref raw in `teardown/audio_evidence/<id>_audio.json`, spectrograms next to them.
Limits: I cannot listen; everything is measured or model-judged. Demucs stems leak (voice bleed in the bed, bed in the voice).

## Master
- Integrated loudness -14.06 .. -14.09 LUFS (cashier -15.11), LRA 1.8-2.2 LU (very flat), true peak -1.6 .. -3.2 dBTP.
- Practically mono: master L/R correlation 0.992-0.997, side/mid -24 .. -29 dB. Voice stem is dead centre (side/mid -33..-35 dB).
  The bed alone is slightly wider (side/mid -9.7 .. -16.3 dB).

## Voice
- Continuous narration: 98-99.8 % of the time active, 208-227 wpm (mean 219). Almost no gaps >= 0.3 s.
- Compressed, close, bright-ish: crest 8.9-9.1 dB, spectral centroid 530-590 Hz, low 63-200 Hz about +9..+12 dB over 1 kHz band, presence 2-5k about -0..-2.3 dB vs 1 kHz.
- Voice stem sits 15.3 .. 20.1 LU (mean 17.7) above the bed stem; bed median is ~21-23 dB below voice in short-term RMS.

## Bed (music)
- CLAP calls the bed "tense suspense music" top-1 in all five (japan/cashier/tickets/memory also "corporate upbeat" / "chillhop" / "epic trailer" as 2nd/3rd).
  Mood "tense music" 4 of 5 (memory: "sad music"). Music present ~93-100 % of the time, never stops.
- NOT quirky pizzicato-comedy. It is a dark, bass-heavy suspense pulse: sub-bass notes (34-140 Hz fundamentals, median note 0.24-0.54 s, on ~56-72 % of the time)
  playing a rhythmic gated line; sparse plucked/mallet/string-pizz notes (500-3000 Hz, discrete, with gaps) on top; soft noise swells / cymbal-like whooshes
  (vertical streaks up to 15 kHz every few seconds); no steady drum kit audible in the stems.
- Tempo: low-band autocorrelation 97 (jar), 104.5 (japan), 100 (cashier), 100.5 (tickets), 96.8 (memory) BPM; all-band acf often returns the double (170-180).
  Cuts are not locked to the beat (cuts-on-beat% ~ chance).
- Key: D minor/major in jar, japan, cashier, tickets (D minor 0.76-0.95 correlation), G major / C minor in memory. Bass root pitch class mostly D.
- Octave balance of the bed (energy share per band, dB re total, mean over refs):
  31-63 Hz -9.3, 63-125 -5.4, 125-250 -9.6, 250-500 -10.7, 500-1k -5.7, 1-2k -11.9, 2-4k -13.7, 4-8k -16.5, 8-16k -26.5. Dark, > 50 % of energy below 125 Hz.

## Ducking
- Because the voice is almost always on, "ducking" = a constant offset. Per band (jar, in-word vs word-gap >= 0.18 s): bass 0.6 dB, mids 3.4 dB, highs 4.5 dB.
  measure.py reports -7.7 (japan), +2.8 (cashier), +0.4 (tickets): refs are inconsistent; there is no obviously pumping sidechain. => we duck mids/highs 5 dB, bass 1 dB, attack 20 ms, release 150 ms.

## SFX
- listen.py candidates: 28-39 per minute (mean 34) but ~75-90 % are classed "part of the music" (bed notes).
  Discrete effects separated from the music: 5.0-9.5 per minute (mean 7.5), i.e. one every ~8 s. Types (CLAP/AST): video-game coin/pickup blips, punch/impact hits (cashier, tickets cluster 3-5 in a row = emphasis burst),
  notification chime, cartoon boing (jar, cashier), fast swoosh (japan, memory), record scratch (tickets), zipper/rub (cashier).
- Whoosh on cuts is NOT the grammar: only 0-67 % of cuts have anything within 0.3 s (mean 32 %), and most of that is the bed. Cut rate itself varies 2.3-21.8 per minute.
  Real effects are mostly placed on narrative beats (punchlines/number words), not on cut points; where they follow a cut it is 0.04-0.32 s after.
- Level: median SFX 5.0-9.9 dB below the voice (peak vs voice median).
- No caption "pop" sounds were detected (near_text 0 %).

## What this means for the kit (and where we deliberately differ)
1. Default style = `suspense` (fitted: key D minor, 98 BPM, sub-bass line, sparse plucks, noise swells, mono-ish).
   `quirky/tension/triumphant/sneaky/lofi` are provided because the brief asks for channel-fitting variety, but the references themselves do not use quirky comedy beds.
2. Mixer defaults: bed 17.5 LU under voice (measured on the ducked bed as in the refs), -14.0 LUFS, TP <= -1.6, bed S/M -13 dB, master near mono, SFX ~8.5/min.
3. Cut whooshes: available (probability `p_cut`, default 0.35 = measured mean) but sparse by default. The director can raise p_cut for a punchier edit; that is a deviation from the measured refs.
