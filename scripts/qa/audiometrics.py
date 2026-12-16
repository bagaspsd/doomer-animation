"""Audio measurements for the QA judge.  numpy + scipy + ffmpeg only.

analyse_audio(mix, voice=None, bed=None, cuts=None)
  mix    path of the full mix (wav/mp4/anything ffmpeg reads)
  voice  path of the isolated voice (demucs vocals.wav for references; voice_only.wav for our films)
  bed    path of the isolated non-voice layer (music+sfx).  If None and voice is given, bed = mix - g*voice (g by least squares)
Returns dict of scalar metrics (see keys) + 'onsets' (times of non-voice transients).
"""
import subprocess, re, json, sys
import numpy as np
from scipy.io import wavfile
from scipy import signal

SR = 22050


def decode(path, sr=SR, mono=True):
    cmd = ['ffmpeg', '-v', 'error', '-i', path, '-vn', '-ac', '1' if mono else '2', '-ar', str(sr), '-f', 'f32le', '-']
    raw = subprocess.run(cmd, capture_output=True).stdout
    x = np.frombuffer(raw, np.float32)
    return x if mono else x.reshape(-1, 2)


def ebur128(path):
    r = subprocess.run(['ffmpeg', '-nostats', '-i', path, '-vn', '-af', 'ebur128=peak=true', '-f', 'null', '-'],
                       capture_output=True, text=True).stderr
    blk = r[r.rfind('Summary:'):]
    g = lambda pat: float(re.search(pat, blk).group(1)) if re.search(pat, blk) else None
    return dict(lufs=g(r'I:\s+(-?[\d.]+) LUFS'), lra=g(r'LRA:\s+(-?[\d.]+) LU'), true_peak=g(r'Peak:\s+(-?[\d.]+) dBFS'))


def db(x):
    return 20 * np.log10(np.maximum(x, 1e-7))


def frame_rms(x, sr, win=0.05):
    n = int(sr * win)
    m = len(x) // n
    return np.sqrt((x[:m * n].reshape(m, n) ** 2).mean(1))


def onsets(x, sr=SR, need=3, thr=9.0):
    """Broadband hit detector for the non-voice layer (sfx: pops, whooshes' attack, impacts, stingers).
    A hit = a moment where the energy in `need` of 3 bands (1.5-3k, 3-6k, 6-10k) rises >= thr dB within 40 ms and the peak is
    clearly above the 1 s running median.  Musical notes usually excite one band only; need=3 keeps the broadband events.
    NOTE: a proxy, not a classifier: hi-hats and snares in a music bed count too.  Apply the same detector to ours and to the refs."""
    f, t, S = signal.stft(x, sr, nperseg=512, noverlap=384)         # hop 128 = 5.8 ms
    P = np.abs(S) ** 2 + 1e-12
    bands = [(1500, 3000), (3000, 6000), (6000, 10000)]
    L = np.stack([10 * np.log10(P[(f >= a) & (f < b)].sum(0)) for a, b in bands])
    k = 7
    rise = np.zeros_like(L)
    for i in range(k, L.shape[1]):
        rise[:, i] = L[:, i] - L[:, i - k:i].min(1)
    tot = L.max(0)
    hop = t[1] - t[0]
    med = signal.medfilt(tot, int(1.0 / hop) // 2 * 2 + 1)
    cnt = (rise >= thr).sum(0)
    sc = np.where(cnt >= need, np.sort(rise, 0)[-need], 0)
    pk, _ = signal.find_peaks(sc, height=thr, distance=int(0.1 / hop))
    pk = [p for p in pk if tot[p] > med[p] + 4]
    return t[pk], sc[pk]


def analyse_audio(mix, voice=None, bed=None, cuts=None, sr=SR):
    out = {}
    out.update(ebur128(mix))
    m = decode(mix, sr)
    dur = len(m) / sr
    out['duration'] = dur
    st = decode(mix, sr, mono=False)
    mid, side = (st[:, 0] + st[:, 1]) / 2, (st[:, 0] - st[:, 1]) / 2
    out['stereo_side_db'] = float(db(np.sqrt((side ** 2).mean())) - db(np.sqrt((mid ** 2).mean())))
    # spectral shape of the whole mix
    f, P = signal.welch(m, sr, nperseg=4096)
    tot = P.sum()
    out['share_above_4k_db'] = float(10 * np.log10(P[f >= 4000].sum() / tot))
    out['share_below_150_db'] = float(10 * np.log10(P[f < 150].sum() / tot))
    out['crest_db'] = float(db(np.abs(m).max()) - db(np.sqrt((m ** 2).mean())))
    v = decode(voice, sr) if voice else None
    b = decode(bed, sr) if bed else None
    if v is not None:
        n = min(len(v), len(m))
        v = v[:n]
        if b is None:
            mm = m[:n]
            g = float((mm * v).sum() / max((v * v).sum(), 1e-9))
            b = mm - g * v
        else:
            b = b[:n]
    if v is not None and b is not None:
        n = min(len(v), len(b)); v, b = v[:n], b[:n]
        rv, rb = frame_rms(v, sr), frame_rms(b, sr)
        dv, dbb = db(rv), db(rb)
        talk = dv > (np.percentile(dv, 95) - 30)
        out['voice_coverage'] = float(talk.mean())
        out['voice_db'] = float(np.median(dv[talk]))
        out['bed_db'] = float(np.median(dbb[talk]))
        out['bed_under_voice_db'] = out['bed_db'] - out['voice_db']
        # ducking: bed level in pauses vs under speech (needs >= 1.5 s of pauses)
        if (~talk).sum() * 0.05 >= 1.5 and talk.sum() > 20:
            out['duck_depth_db'] = float(np.median(dbb[~talk]) - np.median(dbb[talk]))
        else:
            out['duck_depth_db'] = None
        out['bed_present_pct'] = float((dbb > np.percentile(dbb, 95) - 40).mean() * 100)
        ons, rs = onsets(b, sr)
        out['hits_per_min'] = float(len(ons) / dur * 60)
        out['onsets'] = [float(x) for x in ons]
        if cuts is not None and len(cuts):
            cuts = np.asarray(cuts)
            hit = [(np.abs(ons - c + 0.05) < 0.20).any() for c in cuts]      # onset within [-0.15,+0.25] of the cut
            out['cuts_with_sfx_pct'] = float(np.mean(hit) * 100)
            # chance level: same test on random times
            rng = np.random.RandomState(1)
            rnd = rng.uniform(0, dur, 400)
            out['cuts_with_sfx_chance_pct'] = float(np.mean([(np.abs(ons - c + 0.05) < 0.20).any() for c in rnd]) * 100)
        # loudness of the bed relative to total (long-term)
        out['bed_to_total_db'] = float(db(np.sqrt((b ** 2).mean())) - db(np.sqrt((m[:len(b)] ** 2).mean())))
    return out


if __name__ == '__main__':
    import argparse
    ap = argparse.ArgumentParser()
    ap.add_argument('mix'); ap.add_argument('--voice'); ap.add_argument('--bed')
    a = ap.parse_args()
    r = analyse_audio(a.mix, a.voice, a.bed)
    r.pop('onsets', None)
    print(json.dumps(r, indent=1))
