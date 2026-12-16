"""kit_audio.dsp - numpy-only DSP primitives shared by the synth library, the mixer and the analysis tools.

Everything here is deterministic (seeded RNG only) and a pure function of its arguments.
No scipy, no librosa.  Only numpy (+ the stdlib wave module for I/O).
"""
from __future__ import annotations

import wave
from pathlib import Path

import numpy as np

SR = 44100


# ----------------------------------------------------------------------------- basics
def rng(seed: int) -> np.random.Generator:
    return np.random.default_rng(int(seed) & 0xFFFFFFFF)


def tt(d: float, sr: int = SR) -> np.ndarray:
    return np.arange(int(round(d * sr))) / sr


def noise(d: float, seed: int = 1, sr: int = SR) -> np.ndarray:
    return rng(seed).standard_normal(int(round(d * sr)))


def db(x):
    return 20 * np.log10(np.maximum(x, 1e-9))


def undb(d):
    return 10 ** (np.asarray(d, float) / 20)


def mtof(m):
    return 440.0 * 2 ** ((np.asarray(m, float) - 69) / 12)


def ftom(f):
    return 69 + 12 * np.log2(np.asarray(f, float) / 440.0)


def pan2(x, p=0.0):
    """Constant-power pan of mono -> (2,n).  p in [-1,1]."""
    a = (p + 1) * np.pi / 4
    return np.stack([x * np.cos(a), x * np.sin(a)])


def fade(x, fin=0.0, fout=0.01, sr=SR):
    x = np.array(x, float)
    a, b = int(fin * sr), int(fout * sr)
    if a:
        a = min(a, len(x))
        x[:a] *= np.linspace(0, 1, a)
    if b:
        b = min(b, len(x))
        x[-b:] *= np.linspace(1, 0, b)
    return x


def norm_peak(x, peak=1.0):
    m = np.max(np.abs(x))
    return x if m < 1e-12 else x * (peak / m)


def pad_to(x, n):
    if x.shape[-1] >= n:
        return x[..., :n]
    return np.pad(x, [(0, 0)] * (x.ndim - 1) + [(0, n - x.shape[-1])])


def mix_into(buf, x, t, gain_db=0.0, pan=0.0, sr=SR):
    """Add x (mono (n,) or stereo (2,n)) into stereo buffer buf (2,N) at time t seconds."""
    i = int(round(t * sr))
    n = x.shape[-1]
    if i >= buf.shape[1] or i + n <= 0:
        return
    s0 = max(0, -i)
    i0 = max(i, 0)
    m = min(n - s0, buf.shape[1] - i0)
    if m <= 0:
        return
    g = 10 ** (gain_db / 20)
    seg = x[..., s0:s0 + m] * g
    buf[:, i0:i0 + m] += pan2(seg, pan) if seg.ndim == 1 else seg


# ----------------------------------------------------------------------------- filters (FFT, zero phase)
def ffilt(x, lo=None, hi=None, order=2, sr=SR):
    """Zero-phase band filter with Butterworth-like magnitude. lo = high-pass corner, hi = low-pass corner."""
    n = len(x)
    nf = int(2 ** np.ceil(np.log2(n + 4096)))
    X = np.fft.rfft(x, nf)
    f = np.maximum(np.fft.rfftfreq(nf, 1 / sr), 1e-3)
    g = np.ones_like(f)
    if lo:
        g /= np.sqrt(1 + (lo / f) ** (2 * order))
    if hi:
        g /= np.sqrt(1 + (f / hi) ** (2 * order))
    return np.fft.irfft(X * g, nf)[:n]


def ffilt_curve(x, freqs, gains_db, sr=SR):
    """Zero-phase EQ from a (freq, dB) breakpoint list, interpolated on log-frequency."""
    n = len(x)
    nf = int(2 ** np.ceil(np.log2(n + 4096)))
    X = np.fft.rfft(x, nf)
    f = np.maximum(np.fft.rfftfreq(nf, 1 / sr), 1.0)
    g = np.interp(np.log(f), np.log(np.asarray(freqs, float)), np.asarray(gains_db, float))
    return np.fft.irfft(X * 10 ** (g / 20), nf)[:n]


def resonator(x, f, q=8.0, sr=SR):
    """Narrow band-pass (zero phase) - used for body/formant resonances."""
    n = len(x)
    nf = int(2 ** np.ceil(np.log2(n + 4096)))
    X = np.fft.rfft(x, nf)
    ff = np.fft.rfftfreq(nf, 1 / sr)
    g = 1 / np.sqrt(1 + (q * (ff / f - f / np.maximum(ff, 1e-3))) ** 2)
    return np.fft.irfft(X * g, nf)[:n]


def sweep_filter(x, f0, f1, q=2.0, sr=SR, blocks=24):
    """Low-pass whose corner glides f0 -> f1 (exponential) - done as overlap-add of fixed filters. Good for whoosh/riser."""
    n = len(x)
    out = np.zeros(n)
    edges = np.linspace(0, n, blocks + 1).astype(int)
    w = np.zeros(n)
    for b in range(blocks):
        a, e = edges[b], edges[b + 1]
        pad = (e - a) // 2
        lo, hi = max(0, a - pad), min(n, e + pad)
        fc = f0 * (f1 / f0) ** ((b + 0.5) / blocks)
        seg = ffilt(x[lo:hi], hi=fc, order=int(q))
        win = np.hanning(hi - lo + 2)[1:-1]
        out[lo:hi] += seg * win
        w[lo:hi] += win
    return out / np.maximum(w, 1e-6)


def smooth(x, k):
    """Moving average (same length)."""
    k = max(1, int(k))
    if k == 1:
        return np.array(x, float)
    c = np.cumsum(np.pad(np.asarray(x, float), (k, k), mode='edge'))
    return (c[2 * k:] - c[:-2 * k])[:len(x)] / (2 * k)


def follow(x, a, r):
    """One-pole attack/release envelope follower (per-sample python loop: use on frame-rate envelopes only)."""
    y = np.empty(len(x))
    s = 0.0
    for i, v in enumerate(x):
        s += (a if v > s else r) * (v - s)
        y[i] = s
    return y


def env_follow_fast(x, sr, attack, release, hop=64):
    """Peak-ish envelope follower evaluated at hop-rate then linearly interpolated back (fast)."""
    n = len(x)
    m = int(np.ceil(n / hop))
    pad = np.pad(np.abs(x), (0, m * hop - n))
    e = pad.reshape(m, hop).max(1)
    a = 1 - np.exp(-hop / (attack * sr + 1e-9))
    r = 1 - np.exp(-hop / (release * sr + 1e-9))
    s = follow(e, a, r)
    return np.interp(np.arange(n) / hop - 0.5, np.arange(m), s)


# ----------------------------------------------------------------------------- envelopes
def adsr(n, a, d, s, r, sr=SR, curve=2.0):
    """Exponential-ish ADSR of n samples (a,d,r in seconds, s sustain level)."""
    t = np.arange(n) / sr
    na = a
    e = np.where(t < na, (t / max(na, 1e-6)) ** 1.0, 1.0)
    dd = np.clip((t - na) / max(d, 1e-6), 0, 1)
    e = np.where(t >= na, 1 - (1 - s) * (1 - (1 - dd) ** curve), e)
    tr = np.clip((t - (n / sr - r)) / max(r, 1e-6), 0, 1)
    return e * (1 - tr) ** 1.5


def expdecay(d, tau, sr=SR, attack=0.001):
    t = tt(d, sr)
    return np.exp(-t / tau) * np.clip(t / max(attack, 1e-6), 0, 1)


# ----------------------------------------------------------------------------- resampling / pitch
def resample_lin(x, ratio):
    """Playback-rate change by `ratio` (>1 = faster/higher) with cubic-ish (linear on 4x-oversampled) interpolation."""
    n = len(x)
    m = int(n / ratio)
    idx = np.arange(m) * ratio
    i0 = np.floor(idx).astype(int)
    fr = idx - i0
    i1 = np.minimum(i0 + 1, n - 1)
    i0 = np.minimum(i0, n - 1)
    return x[i0] * (1 - fr) + x[i1] * fr


def glide_osc(f_curve, sr=SR, harmonics=None):
    """Oscillator following per-sample frequency curve; harmonics = list of (k, amp). Returns signal."""
    ph = np.cumsum(2 * np.pi * f_curve / sr)
    if harmonics is None:
        return np.sin(ph)
    return sum(a * np.sin(k * ph) for k, a in harmonics)


# ----------------------------------------------------------------------------- reverb
def synth_ir(rt60=0.5, pre=0.012, brightness=0.55, stereo=True, seed=7, early=6, sr=SR, damp_hz=6500.0):
    """Synthetic room impulse response: sparse early reflections + exponentially decaying, progressively low-passed
    noise tail. Returns (2,n) (or (n,) if stereo False). Pure function of its args."""
    n = int((rt60 * 1.1 + pre + 0.1) * sr)
    out = np.zeros((2, n))
    for ch in range(2):
        r = rng(seed * 10 + ch)
        t = np.arange(n) / sr
        tail = r.standard_normal(n)
        # progressive damping: blend between broadband & low-passed noise as time passes
        lp = ffilt(tail, hi=max(900.0, damp_hz * brightness * 1.6), order=2, sr=sr)
        lp2 = ffilt(tail, hi=max(500.0, damp_hz * brightness * 0.5), order=2, sr=sr)
        mixw = np.clip(t / (rt60 * 0.8), 0, 1)
        tail = (tail * (1 - mixw) * brightness + lp * (1 - mixw) * (1 - brightness) + lp2 * mixw)
        dec = 10 ** (-3 * t / rt60)  # -60 dB at rt60
        tail *= dec * np.clip((t - pre) / 0.012, 0, 1)
        out[ch] = tail * 0.25
        for k in range(early):
            td = pre + 0.004 + r.random() * 0.045 + k * 0.006
            i = int(td * sr)
            if i < n:
                out[ch, i] += (r.random() * 0.5 + 0.4) * (-1 if r.random() < 0.5 else 1) * 10 ** (-k * 0.8 / 4)
        out[ch, int(pre * sr)] += 0.0
    if not stereo:
        return out.mean(0)
    return out


def convolve(x, ir):
    """FFT convolution; x (n,) or (2,n); ir (m,) or (2,m). Output length n + m - 1 (caller trims)."""
    x2 = np.atleast_2d(x)
    ir2 = np.atleast_2d(ir)
    if ir2.shape[0] == 1 and x2.shape[0] == 2:
        ir2 = np.repeat(ir2, 2, 0)
    if x2.shape[0] == 1 and ir2.shape[0] == 2:
        x2 = np.repeat(x2, 2, 0)
    n = x2.shape[1] + ir2.shape[1] - 1
    nf = int(2 ** np.ceil(np.log2(n)))
    out = np.stack([np.fft.irfft(np.fft.rfft(x2[c], nf) * np.fft.rfft(ir2[c], nf), nf)[:n] for c in range(x2.shape[0])])
    return out[0] if x.ndim == 1 and ir.ndim == 1 else out


def reverb(x, rt60=0.5, wet=0.25, pre=0.012, brightness=0.55, seed=7, trim=True, tail=True):
    """Add a synthetic-IR reverb to mono or stereo x. Returns stereo (2,n) (+ tail if trim False)."""
    ir = synth_ir(rt60, pre, brightness, True, seed)
    xs = np.atleast_2d(x)
    if xs.shape[0] == 1:
        xs = np.repeat(xs, 2, 0)
    w = convolve(xs, ir)
    n = xs.shape[1]
    if trim:
        w = w[:, :n]
    else:
        xs = np.pad(xs, ((0, 0), (0, w.shape[1] - n)))
    return xs * (1 - wet * 0.5) + w * wet * 1.0


def stereo_widen(x2, width=1.2):
    m = (x2[0] + x2[1]) / 2
    s = (x2[0] - x2[1]) / 2 * width
    return np.stack([m + s, m - s])


def haas(x, ms=14.0, side=1, gain_db=-2.0):
    """Mono -> wide stereo using a Haas delay on one side."""
    d = int(ms / 1000 * SR)
    a = x
    b = np.concatenate([np.zeros(d), x])[:len(x)] * undb(gain_db)
    return np.stack([a, b] if side > 0 else [b, a])


# ----------------------------------------------------------------------------- distortion / dynamics
def softclip(x, drive=1.0):
    return np.tanh(x * drive) / np.tanh(drive)


def bitcrush(x, bits=8, downsample=1):
    q = 2 ** (bits - 1)
    y = np.round(x * q) / q
    if downsample > 1:
        y = np.repeat(y[::downsample], downsample)[:len(x)]
    return y


def compress(x, sr=SR, thresh_db=-20.0, ratio=3.0, attack=0.005, release=0.08, makeup_db=0.0, hop=64):
    """Feed-forward compressor on mono or stereo (linked)."""
    xs = np.atleast_2d(x)
    key = np.max(np.abs(xs), 0)
    e = env_follow_fast(key, sr, attack, release, hop)
    ed = db(e)
    over = np.maximum(ed - thresh_db, 0)
    gr = -over * (1 - 1 / ratio)
    g = undb(gr + makeup_db)
    y = xs * g
    return y[0] if x.ndim == 1 else y


# ----------------------------------------------------------------------------- loudness (ITU-R BS.1770-4)
def _k_weight_curve(f, sr=SR):
    """Magnitude of the BS.1770 K-weighting filter (2-stage biquad) evaluated at f (analytic, bilinear transform)."""
    def biquad_mag(b, a, f):
        w = 2 * np.pi * f / sr
        z1 = np.exp(-1j * w)
        z2 = z1 * z1
        num = b[0] + b[1] * z1 + b[2] * z2
        den = a[0] + a[1] * z1 + a[2] * z2
        return num / den
    # stage 1 high shelf
    f0, G, Q = 1681.974450955533, 3.999843853973347, 0.7071752369554196
    K = np.tan(np.pi * f0 / sr)
    Vh = 10 ** (G / 20)
    Vb = Vh ** 0.4996667741545416
    a0 = 1 + K / Q + K * K
    b1 = [(Vh + Vb * K / Q + K * K) / a0, 2 * (K * K - Vh) / a0, (Vh - Vb * K / Q + K * K) / a0]
    a1 = [1, 2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0]
    # stage 2 high pass
    f0, Q = 38.13547087602444, 0.5003270373238773
    K = np.tan(np.pi * f0 / sr)
    a0 = 1 + K / Q + K * K
    b2 = [1, -2, 1]
    a2 = [1, 2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0]
    return biquad_mag(b1, a1, f) * biquad_mag(b2, a2, f)


def k_weight(x, sr=SR):
    """Apply K-weighting (zero-phase FFT implementation of the BS.1770 magnitude response; ~0.05 LU of a real IIR)."""
    n = len(x)
    nf = int(2 ** np.ceil(np.log2(n + 8192)))
    X = np.fft.rfft(x, nf)
    f = np.fft.rfftfreq(nf, 1 / sr)
    H = np.abs(_k_weight_curve(np.maximum(f, 1e-3), sr))
    return np.fft.irfft(X * H, nf)[:n]


def lufs(x, sr=SR, gate=True, return_blocks=False):
    """Integrated loudness (LUFS) of mono (n,) or stereo (2,n) with BS.1770-4 gating (-70 abs, -10 rel)."""
    xs = np.atleast_2d(np.asarray(x, float))
    kw = np.stack([k_weight(c, sr) for c in xs])
    blk, hop = int(0.4 * sr), int(0.1 * sr)
    n = kw.shape[1]
    if n < blk:
        z = np.mean(kw ** 2, 1).sum()
        return -0.691 + 10 * np.log10(max(z, 1e-12))
    c = np.cumsum(np.pad(kw ** 2, ((0, 0), (1, 0))), 1)
    starts = np.arange(0, n - blk + 1, hop)
    z = (c[:, starts + blk] - c[:, starts]).sum(0) / blk
    l = -0.691 + 10 * np.log10(np.maximum(z, 1e-12))
    if not gate:
        return float(-0.691 + 10 * np.log10(max(z.mean(), 1e-12)))
    keep = l > -70
    if not keep.any():
        return -70.0
    rel = -0.691 + 10 * np.log10(z[keep].mean()) - 10
    keep &= l > rel
    out = float(-0.691 + 10 * np.log10(max(z[keep].mean(), 1e-12))) if keep.any() else -70.0
    return (out, l) if return_blocks else out


def short_term_lufs(x, sr=SR, win=3.0, hop=1.0):
    xs = np.atleast_2d(np.asarray(x, float))
    kw = np.stack([k_weight(c, sr) for c in xs])
    w, h = int(win * sr), int(hop * sr)
    out = []
    for s in range(0, max(1, kw.shape[1] - w + 1), h):
        z = np.mean(kw[:, s:s + w] ** 2, 1).sum()
        out.append(-0.691 + 10 * np.log10(max(z, 1e-12)))
    return np.array(out)


def lra(x, sr=SR):
    st = short_term_lufs(x, sr)
    st = st[st > -70]
    if len(st) < 2:
        return 0.0
    rel = -0.691 + 10 * np.log10(np.mean(10 ** ((st + 0.691) / 10))) - 20
    st = st[st > rel]
    if len(st) < 2:
        return 0.0
    return float(np.percentile(st, 95) - np.percentile(st, 10))


def true_peak_db(x, os=4):
    """4x oversampled (FFT zero-stuffing) true-peak in dBFS."""
    xs = np.atleast_2d(np.asarray(x, float))
    m = 0.0
    for c in xs:
        n = len(c)
        X = np.fft.rfft(c)
        Y = np.zeros(n * os // 2 + 1, complex)
        Y[:len(X)] = X
        y = np.fft.irfft(Y, n * os) * os
        m = max(m, float(np.max(np.abs(y))))
    return float(db(m))


def sample_peak_db(x):
    return float(db(np.max(np.abs(x))))


def limiter(x, ceil_db=-1.6, sr=SR, look=0.004, release=0.08, hop=32):
    """Look-ahead brick-wall-ish limiter on stereo (2,n) / mono. Gain computed from block-max on `hop` grid, min-filtered over the
    look-ahead window then smoothed with a hann kernel so there is no zero-crossing distortion. Final true-peak guard loop."""
    xs = np.atleast_2d(np.asarray(x, float)).copy()
    n = xs.shape[1]
    ceil = undb(ceil_db)
    for _ in range(4):
        key = np.max(np.abs(xs), 0)
        m = int(np.ceil(n / hop))
        pk = np.pad(key, (0, m * hop - n)).reshape(m, hop).max(1)
        g = np.minimum(1.0, ceil / np.maximum(pk, 1e-9))
        lk = max(1, int(look * sr / hop))
        # min filter over +-lk blocks
        gp = np.pad(g, (lk, lk), constant_values=1.0)
        gm = np.min(np.stack([gp[i:i + m] for i in range(2 * lk + 1)]), 0)
        # release: backward-in-time exponential recovery
        rel = 1 - np.exp(-hop / (release * sr))
        out = gm.copy()
        for i in range(m - 2, -1, -1):  # attack handled by min filter; release forward pass
            pass
        s = 1.0
        for i in range(m):
            if gm[i] < s:
                s = gm[i]
            else:
                s += rel * (gm[i] - s)
            out[i] = min(s, gm[i]) if gm[i] < s else s
        # smooth with hann (attack ramp) to avoid steps
        k = max(3, 2 * lk + 1)
        win = np.hanning(k + 2)[1:-1]
        win /= win.sum()
        sm = np.convolve(np.pad(out, (k, k), mode='edge'), win, 'same')[k:-k]
        sm = np.minimum(sm, out)  # never exceed required reduction
        gain = np.interp(np.arange(n) / hop - 0.5, np.arange(m), sm)
        xs = xs * gain
        if true_peak_db(xs) <= ceil_db + 0.05:
            break
        ceil *= 0.97
    return xs[0] if np.ndim(x) == 1 else xs


# ----------------------------------------------------------------------------- I/O
def read_wav(path):
    """Returns (sr, float array (ch,n))."""
    w = wave.open(str(path), 'rb')
    sr, ch, sw, n = w.getframerate(), w.getnchannels(), w.getsampwidth(), w.getnframes()
    raw = w.readframes(n)
    w.close()
    if sw == 2:
        a = np.frombuffer(raw, '<i2').astype(np.float64) / 32768
    elif sw == 3:
        b = np.frombuffer(raw, np.uint8).reshape(-1, 3)
        a = ((b[:, 0].astype(np.int32) | (b[:, 1].astype(np.int32) << 8) | (b[:, 2].astype(np.int32) << 16)) << 8 >> 8) / 8388608
    elif sw == 4:
        a = np.frombuffer(raw, '<i4').astype(np.float64) / 2147483648
    else:
        a = (np.frombuffer(raw, np.uint8).astype(np.float64) - 128) / 128
    return sr, a.reshape(-1, ch).T


def write_wav(path, x, sr=SR):
    """Write float (n,) or (2,n) as 16-bit PCM (clipped; callers must limit first). TPDF dither not applied (limiter handles peak)."""
    xs = np.atleast_2d(x)
    pcm = np.clip(np.round(xs.T * 32767), -32768, 32767).astype('<i2')
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    w = wave.open(str(path), 'wb')
    w.setnchannels(xs.shape[0])
    w.setsampwidth(2)
    w.setframerate(sr)
    w.writeframes(pcm.tobytes())
    w.close()


def resample_to(x, sr_in, sr_out=SR):
    """Band-limited-ish resample by FFT (fine for voice/SFX; whole-file)."""
    if sr_in == sr_out:
        return x
    xs = np.atleast_2d(x)
    n_out = int(round(xs.shape[1] * sr_out / sr_in))
    X = np.fft.rfft(xs, axis=1)
    Y = np.zeros((xs.shape[0], n_out // 2 + 1), complex)
    m = min(X.shape[1], Y.shape[1])
    Y[:, :m] = X[:, :m]
    y = np.fft.irfft(Y, n_out, axis=1) * (n_out / xs.shape[1])
    return y[0] if np.ndim(x) == 1 else y
