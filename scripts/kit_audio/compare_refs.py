"""kit_audio.compare_refs - numeric + spectrogram comparison of a remix against the 5 reference videos' measured audio.

python3 -m kit_audio.compare_refs <mix.wav> <bed_only.wav> <voice_only.wav> <report.json> <out_dir> [bed_label]   (cwd = scripts/)
Reads teardown/audio_evidence/<id>_audio.json for the references (written by kit_audio.teardown_refs).
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np

from . import dsp, viz
from .teardown_refs import octave_spectrum_db, spectral_flux, tempo_from_env, frames_rms_db, band_frames_db, HOP

IDS = ['jar', 'japan', 'cashier', 'tickets', 'memory']
EV = Path(__file__).resolve().parents[2] / 'teardown/audio_evidence'


def bass_stats(bed, sr):
    x = bed.mean(0)
    low = dsp.ffilt(x, hi=150, sr=sr)
    e = frames_rms_db(low, sr, hop=0.02, win=0.05)
    on = e > np.percentile(e, 90) - 12
    lens = []
    k = 0
    while k < len(on):
        if on[k]:
            j = k
            while j < len(on) and on[j]:
                j += 1
            lens.append((j - k) * 0.02)
            k = j
        else:
            k += 1
    lens = np.array([l for l in lens if l >= 0.08])
    return dict(duty=float(on.mean()), note_med=float(np.median(lens)), p25=float(np.percentile(lens, 25)), p75=float(np.percentile(lens, 75)))


def duck_db(bed, voice, words):
    """bed level inside words vs in word gaps >= 0.18 s, per band (dB, positive = ducked)."""
    sr = dsp.SR
    bands = [(40, 250), (250, 2000), (2000, 8000)]
    bb = band_frames_db(bed, sr, bands)
    m = bb.shape[1]
    vact = np.zeros(m, bool)
    gm = np.zeros(m, bool)
    for i, w in enumerate(words):
        vact[int(w['s'] / HOP):min(m, int(w['e'] / HOP))] = True
        if i + 1 < len(words) and words[i + 1]['s'] - w['e'] >= 0.18:
            gm[int((w['e'] + 0.05) / HOP):min(m, int((words[i + 1]['s'] - 0.02) / HOP))] = True
    return [float(np.median(bb[k, :m][gm]) - np.median(bb[k, :m][vact])) if gm.any() else None for k in range(3)]


def main():
    mixp, bedp, voicep, repp, out = sys.argv[1:6]
    label = sys.argv[6] if len(sys.argv) > 6 else 'ours'
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    sr, mix = dsp.read_wav(mixp)
    _, bed = dsp.read_wav(bedp)
    _, voc = dsp.read_wav(voicep)
    rep = json.load(open(repp))
    refs = {i: json.load(open(EV / f'{i}_audio.json')) for i in IDS}
    rows = []

    def rng_(key, f=lambda r: r):
        v = [f(refs[i][key]) if key in refs[i] and refs[i][key] is not None else None for i in IDS]
        v = [x for x in v if x is not None]
        return (min(v), max(v)) if v else (None, None)

    ours = dict(lufs=rep['lufs'], lra=rep['lra'], true_peak_db=rep['true_peak_db'], voice_to_bed_lu=rep['voice_to_bed_lu'],
                side_to_mid_db=rep['side_to_mid_db'], corr_LR=rep['corr_LR'])
    for k, lo_hi in (('lufs', None), ('lra', None), ('true_peak_db', None), ('voice_to_bed_lu', None)):
        lo, hi = rng_(k)
        rows.append((k, ours[k], lo, hi))
    lo, hi = rng_('stereo', lambda s: s['side_to_mid_db'])
    rows.append(('master side/mid dB', ours['side_to_mid_db'], lo, hi))
    lo, hi = rng_('stereo', lambda s: s['corr_LR'])
    rows.append(('master corr L/R', ours['corr_LR'], lo, hi))
    rows.append(('bed side/mid dB', float(10 * np.log10(np.mean(((bed[0] - bed[1]) / 2) ** 2) / np.mean(((bed[0] + bed[1]) / 2) ** 2))),) + rng_('bed_stereo_side_to_mid_db'))
    bo = octave_spectrum_db(bed, sr)
    ref_oct = np.array([refs[i]['bed_octave_db'] for i in IDS])
    for k, (lo_, hi_) in enumerate(refs['jar']['octave_bands_hz']):
        rows.append((f'bed oct {lo_}-{hi_} Hz (dB re total)', bo[k], float(ref_oct[:, k].min()), float(ref_oct[:, k].max())))
    bs = bass_stats(bed, sr)
    rows.append(('bass duty (60-72% in refs)', bs['duty'], 0.56, 0.72))
    rows.append(('bass note median len s', bs['note_med'], 0.24, 0.54))
    rows.append(('SFX per minute (discrete, listen.py)', rep['sfx_per_min'], 5.0, 9.5))
    from .teardown_refs import tempo_from_env
    t_ = tempo_from_env(spectral_flux(bed.mean(0), sr, lo=30, hi=8000))
    bpm_ = t_[0] / 2 if t_[0] > 140 else t_[0]
    rows.append(('bed tempo BPM (acf, folded to <140; refs 96-105)', bpm_, 96.0, 106.0))
    words = json.load(open(Path(__file__).resolve().parents[2] / 'src/films/titanic/words.json')) if 'titanic' in repp.lower() else None
    if words:
        d = duck_db(bed, voc, words)
        ref_d = {'jar': [-0.6, 3.4, 4.5]}
        rows.append(('duck bass dB (jar -0.6)', d[0], -1.0, 2.0))
        rows.append(('duck mid dB (jar 3.4)', d[1], 0.4, 7.7))
        rows.append(('duck high dB (jar 4.5)', d[2], 2.0, 6.0))
    lines = [f'| metric | {label} | ref min | ref max | verdict |', '|---|---|---|---|---|']
    res = []
    for name, v, lo, hi in rows:
        if lo is None or v is None:
            continue
        tol = 0.15 * (abs(hi - lo) + 1.0)
        ok = (lo - tol) <= v <= (hi + tol)
        res.append(dict(metric=name, ours=round(float(v), 2), ref_min=round(float(lo), 2), ref_max=round(float(hi), 2), ok=bool(ok)))
        lines.append(f'| {name} | {v:.2f} | {lo:.2f} | {hi:.2f} | {"PASS" if ok else "OUT"} |')
    (out / 'compare_table.md').write_text('\n'.join(lines))
    (out / 'compare.json').write_text(json.dumps(res, indent=1))
    print('\n'.join(lines))
    # spectrograms: ours vs jar bed, same scale
    viz.spectrogram(bed[:, :44100 * 20], out / 'ours_bed_0_20.png', fmax=14000, hop=256, title=f'{label} bed 0-20s (ours)', height=260)
    sr_, jb = dsp.read_wav(Path('/home/user/ws/ref5/jar/work/cache/stems/htdemucs/audio44/no_vocals.wav'))
    viz.spectrogram(jb[:, :44100 * 20], out / 'jar_bed_0_20.png', fmax=14000, hop=256, title='jar bed 0-20s (reference)', height=260)
    viz.stack([out / 'jar_bed_0_20.png', out / 'ours_bed_0_20.png'], out / 'bed_vs_reference.png')


if __name__ == '__main__':
    main()
