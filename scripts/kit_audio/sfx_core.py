"""kit_audio.sfx_core - helpers + registry shared by the SFX modules.

An SFX generator is `fn(seed=int, **params) -> np.ndarray` mono (n,) or stereo (2,n), 44.1 kHz.  It is registered with
@sfx(category, description, rel_db=..., aliases=...), where rel_db is the default peak level relative to the narration
peak that the mixer uses (see mix.py), measured from the references (SFX sit ~5-12 dB under the voice peak).
"""
from __future__ import annotations

import numpy as np

from . import dsp
from .dsp import SR, ffilt, noise, tt

REG: dict = {}


def sfx(cat, desc, rel_db=-10.0, aliases=()):
    def deco(fn):
        REG[fn.__name__] = dict(fn=fn, cat=cat, desc=desc, rel_db=rel_db)
        for a in aliases:
            REG[a] = REG[fn.__name__]
        return fn
    return deco


# ------------------------------------------------------------------ building blocks
def env_ar(d, a=0.005, peak=0.5, curve_up=1.5, curve_dn=2.0, sr=SR):
    """Attack/release envelope: rises over fraction `peak` of d (min a), falls the rest. Unit peak."""
    n = int(d * sr)
    t = np.arange(n) / sr
    tp = max(a, peak * d)
    up = np.clip(t / tp, 0, 1) ** curve_up
    dn = np.clip((d - t) / max(d - tp, 1e-4), 0, 1) ** curve_dn
    return np.where(t < tp, up, dn)


def sweep_bp(x, f0, f1, width=2.5, blocks=28):
    """Swept band-pass (centre glides f0->f1 exponentially; passband spans centre/width .. centre*width). Overlap-add of FFT filters."""
    n = len(x)
    out = np.zeros(n)
    w = np.zeros(n)
    edges = np.linspace(0, n, blocks + 1).astype(int)
    for b in range(blocks):
        a, e = edges[b], edges[b + 1]
        pad = (e - a) // 2
        lo, hi = max(0, a - pad), min(n, e + pad)
        fc = f0 * (f1 / f0) ** ((b + 0.5) / blocks)
        seg = ffilt(x[lo:hi], lo=fc / width, hi=min(fc * width, 20000), order=2)
        win = np.hanning(hi - lo + 2)[1:-1]
        out[lo:hi] += seg * win
        w[lo:hi] += win
    return out / np.maximum(w, 1e-6)


def tone_sweep(d, f0, f1, curve=1.0, harmonics=((1, 1.0),), sr=SR):
    t = np.arange(int(d * sr)) / sr
    u = (t / d) ** curve
    f = f0 * (f1 / f0) ** u
    ph = np.cumsum(2 * np.pi * f / sr)
    return sum(a * np.sin(k * ph) for k, a in harmonics)


def lin_sweep(d, f0, f1, sr=SR):
    t = np.arange(int(d * sr)) / sr
    f = f0 + (f1 - f0) * t / d
    return np.sin(np.cumsum(2 * np.pi * f / sr))


def modal(d, modes, f=1.0, sr=SR):
    """Sum of decaying sinusoids [(freq_ratio_or_hz, amp, tau)] * f."""
    t = np.arange(int(d * sr)) / sr
    out = np.zeros(len(t))
    for fr, a, tau in modes:
        ff = fr * f
        if ff < sr / 2.2:
            out += a * np.sin(2 * np.pi * ff * t) * np.exp(-t / tau)
    return out


def stereo_pan_sweep(x, p0=-1.0, p1=1.0, curve=1.0):
    n = len(x)
    p = p0 + (p1 - p0) * (np.arange(n) / n) ** curve
    a = (p + 1) * np.pi / 4
    return np.stack([x * np.cos(a), x * np.sin(a)])


def finish(x, hp=30.0, lp=None, sat=0.0, rev=None, peak_db=-1.0, fade_in=0.0008, fade_out=0.01, tail_fade=None):
    """Final polish for any SFX: DC/rumble high-pass, optional low-pass, soft saturation, light reverb ({'rt60','wet'} dict),
    peak-normalise, click-free fades.  Accepts mono or stereo, returns same layout (stereo if rev adds width)."""
    xs = np.atleast_2d(np.asarray(x, float)).copy()
    if hp:
        xs = np.stack([ffilt(c, lo=hp, order=2) for c in xs])
    if lp:
        xs = np.stack([ffilt(c, hi=lp, order=2) for c in xs])
    if sat:
        pk = np.max(np.abs(xs)) + 1e-9
        xs = np.tanh(xs / pk * (1 + sat * 2)) * pk
    if rev:
        xs = dsp.reverb(xs, rt60=rev.get('rt60', 0.4), wet=rev.get('wet', 0.2), brightness=rev.get('bright', 0.5), seed=rev.get('seed', 3),
                        trim=False)
    pk = np.max(np.abs(xs))
    if pk > 0:
        xs = xs / pk * dsp.undb(peak_db)
    n = xs.shape[1]
    a = min(n, int(fade_in * SR))
    if a:
        xs[:, :a] *= np.linspace(0, 1, a)
    b = min(n, int((tail_fade or fade_out) * SR))
    if b:
        xs[:, -b:] *= np.linspace(1, 0, b)
    return xs[0] if np.ndim(x) == 1 and not rev else xs


def trim_silence(x, thresh_db=-60.0):
    xs = np.atleast_2d(x)
    m = np.max(np.abs(xs), 0)
    idx = np.where(m > dsp.undb(thresh_db) * m.max())[0]
    if len(idx) == 0:
        return x
    e = idx[-1] + int(0.01 * SR)
    return xs[:, :e] if np.ndim(x) > 1 else xs[0, :e]


def place(buf, x, t, g=1.0):
    """Add x into 1-D buf at time t (s), clipped to the buffer."""
    i = int(round(t * SR))
    if i >= len(buf) or i + len(x) <= 0:
        return
    s0 = max(0, -i)
    m = min(len(x) - s0, len(buf) - max(i, 0))
    if m > 0:
        buf[max(i, 0):max(i, 0) + m] += x[s0:s0 + m] * g
