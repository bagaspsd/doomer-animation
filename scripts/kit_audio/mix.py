"""kit_audio.mix - the automatic mixer.  Voice + synthesized bed + SFX placed by the measured grammar -> -14 LUFS stereo wav.

CLI (cwd = scripts/):
  python3 -m kit_audio.mix --voice public/titanic/voice.wav --words src/films/titanic/words.json [--cuts cuts.json]
        [--events events.json] [--style suspense] [--bpm 98] [--key D] [--seed 1] [--out out.wav] [--report report.json]
Python:
  from kit_audio import mix; res = mix.mix_film(voice_path, words, cuts, events, style='suspense', out='mix.wav')

Input contract
  words.json  list of {"w": str, "s": sec, "e": sec, "p": punctuation-after (optional)}   (the engine's words.json)
  cuts        list of seconds (or {"cuts":[{"t":..}, ...]} like the measure output) - the film's shot boundaries
  events.json {"events":[{"t": sec, "sfx": "ice_crack", "gain_db": 0, "pan": 0, "seed": 1, "anchor": "hit|start|end", "params": {}}],
               "sections":[{"t":0,"kind":"intro"},{"t":12,"kind":"build"}...],      (optional; bed arrangement automation)
               "emphasis":[word indices or seconds],   (optional extra pop/ding words)   "no_auto":[seconds]   (suppress auto SFX near these)}
Output: stereo 16-bit wav, integrated -14.0 LUFS (+-0.2), true peak <= -1.5 dBFS, exactly the voice length (+ tail).

Measured grammar (see teardown/audio_spec.md): bed ~17-18 LU under the voice (15.3-20.1 across 5 refs), mids/highs of the bed ducked
~3-5 dB under speech while the bass keeps playing, nearly mono master (side/mid -24..-28 dB), SFX peaks 5-10 dB under the voice peak.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

from . import bgm, dsp, sfx
from .dsp import SR, rng

TARGET_LUFS = -14.0
TP_CEIL = -1.6


# ------------------------------------------------------------------------------ voice
def process_voice(v, sr, hp=70.0, comp=True):
    """Narration polish: resample, high-pass, mud cut, presence lift, gentle compression (ref crest ~9 dB)."""
    v = np.atleast_2d(v).mean(0)
    if sr != SR:
        v = dsp.resample_to(v, sr, SR)
    v = dsp.ffilt_curve(dsp.ffilt(v, lo=hp, order=2), [60, 200, 350, 1000, 3000, 5000, 9000, 16000], [-3, 0, -1.2, 0, 1.8, 2.0, 0.8, -3])
    if comp:
        v = dsp.compress(v, thresh_db=-22, ratio=2.4, attack=0.006, release=0.12, makeup_db=0.0)
    return v


def voice_env(v, win=0.02):
    """Linear RMS envelope (per-sample, smoothed) of the voice for sidechain use."""
    k = max(1, int(win * SR))
    return np.sqrt(np.maximum(dsp.smooth(v * v, k), 1e-14))


def duck_curve(v, depth_db, attack=0.02, release=0.15, thresh_db=-42.0):
    """Gain curve (linear, per-sample) that dips by depth_db while the voice envelope is above thresh (soft knee over 12 dB)."""
    n = len(v)
    hop = 64
    e = voice_env(v)
    e_db = dsp.db(e)
    drive = np.clip((e_db - thresh_db) / 12.0, 0, 1)             # 0..1 how 'present' the voice is
    m = int(np.ceil(n / hop))
    d = np.pad(drive, (0, m * hop - n)).reshape(m, hop).max(1)
    a = 1 - np.exp(-hop / (attack * SR))
    r = 1 - np.exp(-hop / (release * SR))
    s = dsp.follow(d, a, r)
    g = np.interp(np.arange(n) / hop - 0.5, np.arange(m), s)
    return dsp.undb(-depth_db * g)


# Duck depth per band (dB) measured on the references: bass ~0.6, mids ~3.4, highs ~4.5 (jar); japan -7.7 broadband.
DUCK = dict(low=(0, 250, 1.0), mid=(250, 2500, 5.0), high=(2500, 22050, 5.5))


def duck_bed(bed, voice, depth_scale=1.0):
    """Multiband sidechain duck of the bed by the voice (bass barely moves, mids/highs get pushed down)."""
    out = np.zeros_like(bed)
    cuts = [(None, 250), (250, 2500), (2500, None)]
    for (lo, hi), (name, (_, _, depth)) in zip(cuts, DUCK.items()):
        g = duck_curve(voice, depth * depth_scale)
        for c in range(bed.shape[0]):
            out[c] += dsp.ffilt(bed[c], lo=lo, hi=hi, order=2) * g[:bed.shape[1]]
    return out


# Reference bed octave spectrum (share of energy per octave band 31-63 .. 8-16k, dB re total) averaged over 5 refs (teardown/audio_spec.json).
REF_BED_OCT_DB = [-9.3, -5.4, -9.6, -10.7, -5.7, -11.9, -13.7, -16.5, -26.5]
OCT_EDGES = [(31, 63), (63, 125), (125, 250), (250, 500), (500, 1000), (1000, 2000), (2000, 4000), (4000, 8000), (8000, 16000)]


def octave_db(x):
    xs = np.atleast_2d(x).mean(0)
    seg = xs[:1 << 21]
    n = 1 << int(np.ceil(np.log2(len(seg))))
    X = np.abs(np.fft.rfft(seg * np.hanning(len(seg)), n)) ** 2
    f = np.fft.rfftfreq(n, 1 / SR)
    p = np.array([X[(f >= lo) & (f < hi)].sum() for lo, hi in OCT_EDGES]) + 1e-18
    return 10 * np.log10(p / p.sum())


def fit_side_to_mid(x, target_db=-13.0):
    """Scale the side channel so the bed's side/mid ratio equals target_db (refs: -9.7 .. -16.3 dB; masters -24..-29 dB)."""
    m, sd = (x[0] + x[1]) / 2, (x[0] - x[1]) / 2
    cur = 10 * np.log10(np.mean(sd ** 2) / max(np.mean(m ** 2), 1e-14))
    k = 10 ** ((target_db - cur) / 20)
    return np.stack([m + sd * k, m - sd * k])


def match_bed_spectrum(bed, strength=1.0, max_db=9.0):
    """Gentle broad EQ pulling the bed's octave balance toward the reference bed balance (low-heavy, dark)."""
    cur = octave_db(bed)
    corr = np.clip((np.array(REF_BED_OCT_DB) - cur) * strength, -max_db, max_db)
    corr -= np.mean(corr[3:6])
    cf = [np.sqrt(lo * hi) for lo, hi in OCT_EDGES]
    out = np.stack([dsp.ffilt_curve(c, [20] + cf + [20000], [corr[0]] + list(corr) + [corr[-1]]) for c in bed])
    return out, corr


# ------------------------------------------------------------------------------ auto SFX placement
def load_json(p):
    return json.load(open(p)) if p else None


def norm_cuts(cuts):
    if cuts is None:
        return []
    if isinstance(cuts, dict):
        cuts = cuts.get('cuts', [])
    return sorted(float(c['t'] if isinstance(c, dict) else c) for c in cuts)


def sfx_peak_offset(x):
    """Time (s) of the first strong transient (first sample above 60% of the clip max) - used to align impacts to a cut."""
    xs = np.atleast_2d(x)
    m = np.max(np.abs(xs), 0)
    i = int(np.argmax(m > 0.6 * m.max()))
    return i / SR


def sfx_energy_centre(x):
    xs = np.atleast_2d(x)
    e = np.sum(xs ** 2, 0)
    c = np.cumsum(e)
    return float(np.searchsorted(c, c[-1] * 0.5)) / SR


def auto_events(words, cuts, duration, seed=1, p_cut=0.5, sfx_per_min=None, emphasis_gap=1.4, hook_boom=True, no_auto=()):
    """Place SFX by the measured grammar.
      * cuts: a whoosh/swish whose energy centre lands ~30 ms before the cut (so the swoosh 'carries' the cut). Choice by what the cut is:
        shot just ended was short (<0.9 s) -> swish; after a pause/long shot (>3.5 s) -> whoosh_slow; otherwise whoosh_fast (random up/down).
        Each cut gets a sound with probability p_cut (refs: 0-67 %, mean 32 %; our default is denser per the brief).
      * emphasis words (numbers, words before ! or ?, first word after a >=0.45 s pause when long, ALL-CAPS): soft pop (ui) 12 ms before word start.
      * first word of the film: none; final word end: soft tick.
    Returns list of events {t, sfx, gain_db, pan, seed, anchor, params, why}."""
    r = rng(seed * 17 + 5)
    ev = []
    cuts = [c for c in cuts if 0.15 < c < duration - 0.1]
    prev = 0.0
    for i, c in enumerate(cuts):
        L = c - prev
        prev = c
        if any(abs(c - t) < 0.3 for t in no_auto):
            continue
        if r.random() > p_cut:
            continue
        if L < 0.9:
            name, params, off = 'swish', {}, 0.02
        elif L > 3.5:
            name, params, off = 'whoosh_slow', {}, 0.0
        else:
            name = 'whoosh_fast'
            params = dict(rise=bool(r.random() < 0.7), d=float(r.uniform(0.26, 0.4)))
            off = 0.03
        ev.append(dict(t=c - off, sfx=name, gain_db=float(r.uniform(-1.5, 0.5)), pan=0.0, seed=int(r.integers(1, 9999)), anchor='centre',
                       params=params, why=f'cut {c:.2f}'))
    # caption emphasis pops
    last_t = -9.0
    for i, w in enumerate(words):
        txt = w['w'].strip()
        bare = ''.join(ch for ch in txt if ch.isalnum())
        if not bare:
            continue
        pause_before = w['s'] - words[i - 1]['e'] if i else 0.0
        punct_after = (w.get('p', '') or '') + ('' if not txt else txt[-1] if not txt[-1].isalnum() else '')
        emph = bare.isdigit() or (bare.isupper() and len(bare) > 2) or ('!' in punct_after) or ('?' in punct_after) or \
            (pause_before >= 0.45 and len(bare) >= 5)
        if emph and w['s'] - last_t >= emphasis_gap and w['s'] > 0.4 and not any(abs(w['s'] - t) < 0.25 for t in no_auto):
            near_cut = any(abs(w['s'] - c) < 0.25 for c in cuts)
            ev.append(dict(t=w['s'] - 0.012, sfx='pop' if not bare.isdigit() else 'ding', gain_db=float(r.uniform(-2, 0)), pan=float(r.uniform(-0.2, 0.2)),
                           seed=int(r.integers(1, 9999)), anchor='start', params={}, why=f'emphasis "{txt}"' + (' (near cut)' if near_cut else '')))
            last_t = w['s']
    if sfx_per_min:
        want = sfx_per_min * duration / 60.0
        if len(ev) > want * 1.25:                       # thin out the weakest (emphasis first, then random cuts)
            keep = sorted(ev, key=lambda e: (e['sfx'] not in ('whoosh_slow', 'whoosh_fast'), r.random()))[:int(want)]
            ev = sorted(keep, key=lambda e: e['t'])
    return sorted(ev, key=lambda e: e['t'])


# ------------------------------------------------------------------------------ main
def render_events(events, N, cache=None):
    """SFX bus (2,N) and per-event meta list. Gains are relative to the *voice peak* (rel_db in the registry + event gain_db)."""
    cache = {} if cache is None else cache
    bus = np.zeros((2, N))
    meta = []
    for e in events:
        name = e['sfx']
        if name not in sfx.REG:
            raise KeyError(f'unknown sfx {name}')
        key = (name, int(e.get('seed', 1)), json.dumps(e.get('params', {}), sort_keys=True))
        x = cache.get(key)
        if x is None:
            x = sfx.as_stereo(sfx.make(name, int(e.get('seed', 1)), **e.get('params', {})))
            cache[key] = x
        anchor = e.get('anchor', 'hit')
        off = 0.0
        if anchor == 'hit':
            off = sfx_peak_offset(x)
        elif anchor == 'centre':
            off = sfx_energy_centre(x)
        elif anchor == 'end':
            off = x.shape[1] / SR
        t0 = float(e['t']) - off
        if anchor == 'centre':
            t0 = float(e['t']) - off
        pan = float(e.get('pan', 0.0))
        xs = x
        if abs(pan) > 1e-6:
            a = (pan + 1) * np.pi / 4
            m = (x[0] + x[1]) / 2
            xs = np.stack([x[0] * 0.5 + m * np.cos(a) * 0.9, x[1] * 0.5 + m * np.sin(a) * 0.9])
        g = e.get('rel_db')
        if g is None:
            g = sfx.REG[name]['rel_db']
        gain = g + float(e.get('gain_db', 0.0))
        dsp.mix_into(bus, xs, t0, gain)
        meta.append(dict(t=round(float(e['t']), 3), sfx=name, gain_db=round(gain, 2), why=e.get('why', '')))
    return bus, meta


def mix_film(voice_path, words, cuts=None, events=None, style='suspense', bpm=None, key=None, seed=1, out=None, bed_path=None,
             bed_rel_lu=17.5, sfx_level_db=0.0, p_cut=0.35, sfx_per_min=9.0, bed_width=0.35, bed_side_db=-13.0, tail=0.45, grid_offset=0.0,
             auto=True, sections=None, bed_ending='stinger', report=None, voice_comp=True, match_spectrum=True):
    """Full pipeline. Returns dict(audio=(2,N) float, report={...})."""
    sr, v = dsp.read_wav(voice_path)
    v = process_voice(v, sr, comp=voice_comp)
    dur = max(len(v) / SR, (words[-1]['e'] if words else 0)) + tail
    N = int(round(dur * SR))
    v = dsp.pad_to(v, N)
    cuts = norm_cuts(cuts)
    ev_in = events or {}
    ev_list = list(ev_in.get('events', []))
    secs = sections or ev_in.get('sections')
    if auto:
        auto_ev = auto_events(words, cuts, dur, seed, p_cut, sfx_per_min, no_auto=ev_in.get('no_auto', []) + [e['t'] for e in ev_list])
    else:
        auto_ev = []
    for e in ev_in.get('emphasis', []):
        t = words[e]['s'] if isinstance(e, int) else float(e)
        auto_ev.append(dict(t=t - 0.012, sfx='pop', gain_db=-1, seed=7, anchor='start', params={}, why='emphasis(explicit)'))
    all_ev = sorted(ev_list + auto_ev, key=lambda e: e['t'])
    # bed
    if bed_path:
        _, bed = dsp.read_wav(bed_path)
        bed = dsp.pad_to(dsp.resample_to(bed, _, SR) if _ != SR else bed, N)
    else:
        bed = bgm.render(style, dur, bpm=bpm, key=key, sections=secs, seed=seed, grid_offset=grid_offset, width=bed_width, ending=bed_ending, level_lufs=-24.0)
    bed = dsp.pad_to(bed, N)
    spec_corr = None
    if match_spectrum:
        bed, spec_corr = match_bed_spectrum(bed)
    bed = fit_side_to_mid(bed, bed_side_db)
    # levels: voice at working level -20 LUFS, bed bed_rel_lu below
    v_l = dsp.lufs(np.stack([v, v]))      # dual-mono (matches how a stereo master is measured)
    v = v * dsp.undb(-20.0 - v_l)
    bed_l = dsp.lufs(bed)
    bed = bed * dsp.undb(-20.0 - bed_rel_lu - bed_l)
    bed_d = duck_bed(bed, v)
    # bed_rel_lu is defined on the *ducked* bed as it sits in the mix (that is how the references were measured): recalibrate
    bed_d = bed_d * dsp.undb(-20.0 - bed_rel_lu - dsp.lufs(bed_d))
    sfx_bus, meta = render_events(all_ev, N)
    vpk = np.percentile(np.abs(v[np.abs(v) > 1e-4]), 99.9) if np.any(np.abs(v) > 1e-4) else 0.3
    sfx_bus = sfx_bus * (vpk * dsp.undb(sfx_level_db))          # rel_db entries are re (unit) -> scale to voice peak
    voice_st = np.stack([v, v])
    mix = voice_st + bed_d + sfx_bus
    # master: loudness -> limiter -> true peak guard
    cur = dsp.lufs(mix)
    g0 = dsp.undb(TARGET_LUFS - cur)
    stems = dict(voice=voice_st * g0, bed=bed_d * g0, sfx=sfx_bus * g0)
    mix = mix * g0
    for it in range(4):
        mix = dsp.limiter(mix, TP_CEIL, look=0.005, release=0.12)
        cur = dsp.lufs(mix)
        if abs(cur - TARGET_LUFS) < 0.1 and dsp.true_peak_db(mix) <= -1.5:
            break
        mix = mix * dsp.undb(TARGET_LUFS - cur)
    mix = dsp.limiter(mix, TP_CEIL, look=0.005, release=0.12)
    rep = analyse(mix, v, bed_d, sfx_bus, all_ev, cuts, words, dur)
    rep['events'] = meta
    rep['bed_spectrum_correction_db'] = None if spec_corr is None else [round(float(c), 2) for c in spec_corr]
    rep['style'] = style
    if out:
        dsp.write_wav(out, mix)
        for nm, arr in stems.items():
            dsp.write_wav(str(out).replace('.wav', f'_{nm}.wav'), arr)
    if report:
        Path(report).write_text(json.dumps(rep, indent=1, default=float))
    return dict(audio=mix, report=rep, voice=v, bed=bed_d, sfx=sfx_bus)


def analyse(mix, v, bed, sfxb, events, cuts, words, dur):
    L = mix.shape[0]
    vl = dsp.lufs(np.stack([v, v]))
    bl = dsp.lufs(bed)
    mid, side = (mix[0] + mix[1]) / 2, (mix[0] - mix[1]) / 2
    r = dict(duration=round(dur, 2), lufs=round(dsp.lufs(mix), 2), lra=round(dsp.lra(mix), 2), true_peak_db=round(dsp.true_peak_db(mix), 2),
             sample_peak_db=round(dsp.sample_peak_db(mix), 2), voice_lufs_in_mix=round(vl, 2), bed_lufs_in_mix=round(bl, 2),
             voice_to_bed_lu=round(vl - bl, 2),
             side_to_mid_db=round(float(10 * np.log10(np.mean(side ** 2) / max(np.mean(mid ** 2), 1e-14))), 2),
             corr_LR=round(float(np.corrcoef(mix[0], mix[1])[0, 1]), 4),
             n_sfx=len(events), sfx_per_min=round(len(events) / dur * 60, 1),
             cuts=len(cuts), cuts_with_sfx_pct=round(100 * np.mean([any(abs(e['t'] - c) < 0.25 for e in events) for c in cuts]), 1) if cuts else None)
    return r


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--voice', required=True)
    ap.add_argument('--words', required=True)
    ap.add_argument('--cuts')
    ap.add_argument('--events')
    ap.add_argument('--style', default='suspense')
    ap.add_argument('--bpm', type=float)
    ap.add_argument('--key')
    ap.add_argument('--seed', type=int, default=1)
    ap.add_argument('--out', required=True)
    ap.add_argument('--report')
    ap.add_argument('--bed-rel-lu', type=float, default=17.5)
    ap.add_argument('--p-cut', type=float, default=0.35)
    ap.add_argument('--sfx-per-min', type=float, default=9.0)
    ap.add_argument('--no-auto', action='store_true')
    a = ap.parse_args()
    res = mix_film(a.voice, load_json(a.words), load_json(a.cuts), load_json(a.events), a.style, a.bpm, a.key, a.seed, a.out,
                   bed_rel_lu=a.bed_rel_lu, p_cut=a.p_cut, sfx_per_min=a.sfx_per_min, auto=not a.no_auto, report=a.report)
    print(json.dumps({k: v for k, v in res['report'].items() if k not in ('events',)}, indent=1))


if __name__ == '__main__':
    main()
