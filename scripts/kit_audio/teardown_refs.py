"""Teardown of the reference audio.  Analysis tool (may use scipy-free numpy only; run with any python3 that has numpy+Pillow).

python3 -m kit_audio.teardown_refs <id> [<id> ...] [--out teardown/audio_evidence]   (cwd = scripts/)
Inputs per id (from /home/user/ws/ref5/<id>/work): cache/audio44.wav (mix), cache/stems/htdemucs/audio44/{vocals,no_vocals}.wav,
cache/cuts.json, cache/transcript.json.  Writes <out>/<id>_audio.json and spectrogram PNGs.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np

from . import dsp, viz

REF = Path('/home/user/ws/ref5')
HOP = 0.01   # 10 ms analysis grid


# ----------------------------------------------------------------------------- feature helpers
def frames_rms_db(x, sr, hop=HOP, win=0.03):
    x = x.mean(0) if x.ndim > 1 else x
    h, w = int(hop * sr), int(win * sr)
    n = (len(x) - w) // h + 1
    c = np.cumsum(np.pad(x ** 2, (1, 0)))
    s = np.arange(n) * h
    return 10 * np.log10(np.maximum((c[s + w] - c[s]) / w, 1e-14))


def band_frames_db(x, sr, bands, hop=HOP, n_fft=2048):
    """Per-frame level (dB) in each (lo,hi) band. Returns (len(bands), frames)."""
    x = x.mean(0) if x.ndim > 1 else x
    h = int(hop * sr)
    n = (len(x) - n_fft) // h + 1
    win = np.hanning(n_fft)
    f = np.fft.rfftfreq(n_fft, 1 / sr)
    out = np.zeros((len(bands), n))
    # process in chunks to bound memory
    for a in range(0, n, 2000):
        b = min(n, a + 2000)
        idx = np.arange(n_fft)[None, :] + h * np.arange(a, b)[:, None]
        P = np.abs(np.fft.rfft(x[idx] * win, axis=1)) ** 2 / n_fft
        for k, (lo, hi) in enumerate(bands):
            m = (f >= lo) & (f < hi)
            out[k, a:b] = 10 * np.log10(np.maximum(P[:, m].sum(1), 1e-14))
    return out


def spectral_flux(x, sr, hop=HOP, n_fft=1024, lo=0, hi=22050):
    x = x.mean(0) if x.ndim > 1 else x
    h = int(hop * sr)
    n = (len(x) - n_fft) // h + 1
    win = np.hanning(n_fft)
    f = np.fft.rfftfreq(n_fft, 1 / sr)
    m = (f >= lo) & (f < hi)
    prev = None
    flux = np.zeros(n)
    for a in range(0, n, 2000):
        b = min(n, a + 2000)
        idx = np.arange(n_fft)[None, :] + h * np.arange(a, b)[:, None]
        S = np.log1p(30 * np.abs(np.fft.rfft(x[idx] * win, axis=1))[:, m] / np.sqrt(n_fft))
        if prev is not None:
            S = np.concatenate([prev[None], S])
            d = np.maximum(S[1:] - S[:-1], 0).sum(1)
        else:
            d = np.maximum(S[1:] - S[:-1], 0).sum(1)
            d = np.concatenate([[0], d])
        flux[a:b] = d
        prev = S[-1]
    return flux


def pick_peaks(e, thr, min_gap):
    pk = []
    for i in range(1, len(e) - 1):
        if e[i] > thr and e[i] >= e[i - 1] and e[i] > e[i + 1]:
            if pk and i - pk[-1] < min_gap:
                if e[i] > e[pk[-1]]:
                    pk[-1] = i
            else:
                pk.append(i)
    return pk


def tempo_from_env(env, hop=HOP, lo=60, hi=180):
    """Autocorrelation tempo estimate, returns (bpm, confidence, acf lags)."""
    e = env - np.mean(env)
    n = len(e)
    nf = 1 << int(np.ceil(np.log2(2 * n)))
    F = np.fft.rfft(e, nf)
    ac = np.fft.irfft(F * np.conj(F))[:n]
    ac /= max(ac[0], 1e-12)
    lags = np.arange(n) * hop
    best, bconf = 0, 0
    cand = []
    for bpm in np.arange(lo, hi + 0.25, 0.25):
        # sum of acf at 1x, 2x, 0.5x beat period (metrical support)
        p = 60 / bpm
        v = 0
        for mult, w in ((1, 1.0), (2, 0.5), (4, 0.25), (0.5, 0.5)):
            i = int(round(p * mult / hop))
            if 0 < i < n - 2:
                v += w * ac[i - 1:i + 2].max()
        cand.append((v, bpm))
    cand.sort(reverse=True)
    return cand[0][1], float(cand[0][0]), cand[:6]


def chroma_key(x, sr, lo=110, hi=1800, n_fft=8192):
    x = x.mean(0) if x.ndim > 1 else x
    win = np.hanning(n_fft)
    f = np.fft.rfftfreq(n_fft, 1 / sr)
    m = (f >= lo) & (f <= hi)
    pc = (np.round(12 * np.log2(f[m] / 440) + 69).astype(int)) % 12
    chroma = np.zeros(12)
    for a in range(0, len(x) - n_fft, n_fft // 2):
        S = np.abs(np.fft.rfft(x[a:a + n_fft] * win))[m]
        for k in range(12):
            chroma[k] += np.sum(S[pc == k] ** 2)
    chroma /= chroma.sum() + 1e-12
    maj = np.array([6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88])
    mnr = np.array([6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17])
    names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
    sc = []
    for k in range(12):
        sc.append((np.corrcoef(chroma, np.roll(maj, k))[0, 1], names[k] + ' major'))
        sc.append((np.corrcoef(chroma, np.roll(mnr, k))[0, 1], names[k] + ' minor'))
    sc.sort(reverse=True)
    return sc[:3], chroma


OCT = [(31, 63), (63, 125), (125, 250), (250, 500), (500, 1000), (1000, 2000), (2000, 4000), (4000, 8000), (8000, 16000)]


def octave_spectrum_db(x, sr):
    """Long-term octave band level relative to the total (dB) - 'spectral balance'."""
    b = band_frames_db(x, sr, OCT, hop=0.05, n_fft=4096)
    p = 10 ** (b / 10)
    mean = p.mean(1)
    return (10 * np.log10(mean / mean.sum())).tolist()


# ----------------------------------------------------------------------------- main per-ref analysis
def analyze(rid, out_dir):
    base = REF / rid / 'work'
    cache = base / 'cache'
    mix_p = cache / 'audio44.wav'
    st = cache / 'stems/htdemucs/audio44'
    R = {'id': rid}
    sr, mix = dsp.read_wav(mix_p)
    dur = mix.shape[1] / sr
    R['duration'] = dur
    R['lufs'] = round(dsp.lufs(mix, sr), 2)
    R['lra'] = round(dsp.lra(mix, sr), 2)
    R['true_peak_db'] = round(dsp.true_peak_db(mix), 2)
    R['sample_peak_db'] = round(dsp.sample_peak_db(mix), 2)
    # stereo
    L, Rr = mix
    mid, side = (L + Rr) / 2, (L - Rr) / 2
    R['stereo'] = {'corr_LR': round(float(np.corrcoef(L, Rr)[0, 1]), 3),
                   'side_to_mid_db': round(float(10 * np.log10(np.mean(side ** 2) / max(np.mean(mid ** 2), 1e-14))), 2)}
    cuts_j = json.load(open(cache / 'cuts.json')) if (cache / 'cuts.json').exists() else {'cuts': []}
    cuts = [c['t'] for c in cuts_j['cuts']]
    R['cuts'] = cuts
    tr = json.load(open(cache / 'transcript.json')) if (cache / 'transcript.json').exists() else None
    words = [w for s in tr['segments'] for w in s['words']] if tr else []
    R['n_words'] = len(words)
    if not (st / 'vocals.wav').exists():
        R['stems'] = False
        return R, None
    R['stems'] = True
    _, voc = dsp.read_wav(st / 'vocals.wav')
    _, bed = dsp.read_wav(st / 'no_vocals.wav')
    R['voice_lufs'] = round(dsp.lufs(voc, sr), 2)
    R['bed_lufs'] = round(dsp.lufs(bed, sr), 2)
    R['voice_to_bed_lu'] = round(R['voice_lufs'] - R['bed_lufs'], 2)
    # voice-activity from stem
    vdb = frames_rms_db(voc, sr)
    vthr = np.percentile(vdb, 95) - 30
    active = vdb > vthr
    # close short holes (<120 ms) and drop blips (<80ms)
    act = active.copy()
    i = 0
    n = len(act)
    while i < n:
        if not act[i]:
            j = i
            while j < n and not act[j]:
                j += 1
            if 0 < i and j < n and (j - i) * HOP < 0.12:
                act[i:j] = True
            i = j
        else:
            i += 1
    R['voice_active_pct'] = round(float(act.mean() * 100), 1)
    # phrases separated by gaps >= 0.3 s
    segs = []
    i = 0
    while i < n:
        if act[i]:
            j = i
            while j < n and act[j]:
                j += 1
            segs.append((i * HOP, j * HOP))
            i = j
        else:
            i += 1
    gaps = [(segs[k][1], segs[k + 1][0]) for k in range(len(segs) - 1) if segs[k + 1][0] - segs[k][1] >= 0.3]
    R['voice_segments'] = len(segs)
    R['gaps_ge_300ms'] = len(gaps)
    # bed levels
    bdb = frames_rms_db(bed, sr)
    m = min(len(bdb), len(act))
    # tonal music bed estimate: use low band + mid band median (robust against SFX transients)
    bs = np.array(bdb[:m])
    a = act[:m]
    R['bed_db_median_voice'] = round(float(np.median(bs[a])), 2)
    R['bed_db_median_gap'] = round(float(np.median(bs[~a])), 2) if (~a).sum() > 50 else None
    R['bed_db_p10_voice'] = round(float(np.percentile(bs[a], 10)), 2)
    R['bed_db_p90_voice'] = round(float(np.percentile(bs[a], 90)), 2)
    R['bed_vs_voice_db_median'] = round(float(np.median(bs[a]) - np.median(vdb[:m][a])), 2)
    # ducking curve around voice onsets after >=0.4 s gaps / offsets
    on, off = [], []
    for k in range(len(segs)):
        if k > 0 and segs[k][0] - segs[k - 1][1] >= 0.4:
            on.append(segs[k][0])
        if k < len(segs) - 1 and segs[k + 1][0] - segs[k][1] >= 0.4:
            off.append(segs[k][1])
    # smoother, music-ish bed level: 25th percentile in 100 ms blocks -> removes spikes
    def curve(times, lo=-0.6, hi=1.0, step=0.1):
        ts = np.arange(lo, hi + 1e-9, step)
        acc = []
        for t0 in times:
            row = []
            for dt in ts:
                i0 = int((t0 + dt) / HOP)
                i1 = i0 + int(step / HOP)
                row.append(np.median(bs[i0:i1]) if 0 <= i0 and i1 < m else np.nan)
            acc.append(row)
        acc = np.array(acc)
        if not len(acc):
            return None
        mm = np.nanmedian(acc, 0)
        return {'t': [round(float(x), 2) for x in ts], 'bed_db_rel_pre': [round(float(v - mm[0]), 2) for v in mm], 'n': len(times)}
    R['duck_onset'] = curve(on)
    R['duck_offset'] = curve(off, lo=-1.0, hi=1.0)
    # bed spectra
    R['bed_octave_db'] = [round(v, 1) for v in octave_spectrum_db(bed, sr)]
    R['voice_octave_db'] = [round(v, 1) for v in octave_spectrum_db(voc, sr)]
    R['octave_bands_hz'] = OCT
    # ---- bed events
    bmono = bed.mean(0)
    # high-pass to ignore bass line, detect transients on >300 Hz
    fx = spectral_flux(bmono, sr, lo=250)
    fx_n = fx - np.convolve(fx, np.ones(51) / 51, 'same')
    thr = np.percentile(fx_n, 90) + 2.0 * np.std(fx_n[fx_n < np.percentile(fx_n, 90)])
    pk = pick_peaks(fx_n, thr, 5)
    R['onsets_hi_n'] = len(pk)
    # SFX-like events: broadband noise bursts. measure 120 ms after onset: flatness and hi/lo ratio, decay
    events = []
    f_ax = np.fft.rfftfreq(4096, 1 / sr)
    for p_ in pk:
        t = p_ * HOP
        i = int(t * sr)
        seg = bmono[i:i + 4096]
        if len(seg) < 4096:
            continue
        S = np.abs(np.fft.rfft(seg * np.hanning(4096))) ** 2 + 1e-12
        cen = float((S * f_ax).sum() / S.sum())
        flat = float(np.exp(np.mean(np.log(S[(f_ax > 200) & (f_ax < 12000)]))) / np.mean(S[(f_ax > 200) & (f_ax < 12000)]))
        hi = float(S[f_ax > 4000].sum() / S.sum())
        lo = float(S[f_ax < 250].sum() / S.sum())
        a = a_db = None
        pre = bmono[max(0, i - 2048):i]
        post = bmono[i:i + int(0.25 * sr)]
        rise = float(10 * np.log10((np.mean(post[:2048] ** 2) + 1e-14) / (np.mean(pre ** 2) + 1e-14))) if len(pre) > 100 else 0.0
        vi = min(int(t / HOP), len(vdb) - 1)
        events.append({'t': round(t, 3), 'centroid': round(cen), 'flat': round(flat, 4), 'hi_frac': round(hi, 3), 'lo_frac': round(lo, 3),
                       'rise_db': round(rise, 1), 'level_db': round(float(10 * np.log10(np.mean(post[:4096] ** 2) + 1e-14)), 1),
                       'voice_active': bool(act[min(vi, len(act) - 1)])})
    R['events'] = events
    # tempo / key
    low = spectral_flux(bmono, sr, lo=30, hi=200)  # kick / bass rhythm
    all_ = spectral_flux(bmono, sr, lo=30, hi=8000)
    bpm_a, conf_a, cand_a = tempo_from_env(all_)
    bpm_l, conf_l, cand_l = tempo_from_env(low)
    R['tempo'] = {'bpm_all': round(bpm_a, 2), 'conf_all': round(conf_a, 3), 'cands_all': [(round(b, 1), round(v, 3)) for v, b in cand_a],
                  'bpm_low': round(bpm_l, 2), 'conf_low': round(conf_l, 3), 'cands_low': [(round(b, 1), round(v, 3)) for v, b in cand_l]}
    key, chroma = chroma_key(bed, sr)
    R['key'] = [(k[1], round(float(k[0]), 3)) for k in key]
    R['chroma'] = [round(float(c), 3) for c in chroma]
    # bed stereo
    bm, bs_ = (bed[0] + bed[1]) / 2, (bed[0] - bed[1]) / 2
    R['bed_stereo_side_to_mid_db'] = round(float(10 * np.log10(np.mean(bs_ ** 2) / max(np.mean(bm ** 2), 1e-14))), 2)
    R['bed_corr_LR'] = round(float(np.corrcoef(bed[0], bed[1])[0, 1]), 3)
    vm, vs = (voc[0] + voc[1]) / 2, (voc[0] - voc[1]) / 2
    R['voice_stereo_side_to_mid_db'] = round(float(10 * np.log10(np.mean(vs ** 2) / max(np.mean(vm ** 2), 1e-14))), 2)
    # events vs cuts / words
    if cuts:
        rel = []
        for c in cuts:
            near = [e['t'] - c for e in events if -0.3 <= e['t'] - c <= 0.5]
            rel.append(near)
        R['cut_event_offsets'] = [[round(x, 3) for x in r] for r in rel]
    # spectrograms
    out_dir.mkdir(parents=True, exist_ok=True)
    viz.spectrogram(mix, out_dir / f'{rid}_mix.png', marks=cuts, title=f'{rid} mix', fmax=16000)
    viz.spectrogram(bed, out_dir / f'{rid}_bed.png', marks=cuts, title=f'{rid} bed (no vocals)', fmax=16000)
    viz.spectrogram(voc, out_dir / f'{rid}_voice.png', marks=cuts, title=f'{rid} voice stem', fmax=16000)
    return R, dict(sr=sr, mix=mix, voc=voc, bed=bed, act=act, vdb=vdb, bdb=bdb, segs=segs)


if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    out = Path('../teardown/audio_evidence')
    for rid in args:
        R, _ = analyze(rid, out)
        (out / f'{rid}_audio.json').write_text(json.dumps(R, indent=1))
        print(rid, {k: v for k, v in R.items() if k not in ('events', 'cuts', 'cut_event_offsets', 'duck_onset', 'duck_offset', 'chroma')})
