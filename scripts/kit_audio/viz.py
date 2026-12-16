"""kit_audio.viz - spectrogram / waveform PNGs with numpy + Pillow only (evidence tooling, not part of synthesis)."""
from __future__ import annotations

import numpy as np
from PIL import Image, ImageDraw

from . import dsp

_STOPS = [(0.0, (0, 0, 8)), (0.18, (40, 12, 90)), (0.4, (150, 30, 110)), (0.62, (235, 90, 40)), (0.82, (252, 190, 50)),
          (1.0, (252, 252, 200))]


def _cmap(v):
    v = np.clip(v, 0, 1)
    xs = [s[0] for s in _STOPS]
    out = np.zeros(v.shape + (3,))
    for c in range(3):
        out[..., c] = np.interp(v, xs, [s[1][c] for s in _STOPS])
    return out.astype(np.uint8)


def stft_db(x, sr=dsp.SR, n_fft=2048, hop=512):
    x = np.asarray(x, float)
    if x.ndim > 1:
        x = x.mean(0)
    win = np.hanning(n_fft)
    m = 1 + (len(x) - n_fft) // hop
    idx = np.arange(n_fft)[None, :] + hop * np.arange(m)[:, None]
    S = np.abs(np.fft.rfft(x[idx] * win, axis=1)) / (n_fft / 4)
    return 20 * np.log10(np.maximum(S, 1e-7)).T, hop / sr  # (freq, time)


def spectrogram(x, path, sr=dsp.SR, fmax=12000, width=1600, height=360, dyn=80, title='', marks=None, mark_color=(0, 255, 255),
                n_fft=2048, hop=512, log_f=True):
    """Save a log-frequency spectrogram. marks = list of times (s) drawn as vertical ticks at the top."""
    S, dt = stft_db(x, sr, n_fft, hop)
    f = np.fft.rfftfreq(n_fft, 1 / sr)
    top = S.max()
    S = (S - (top - dyn)) / dyn
    fmin = 40.0
    ys = np.geomspace(fmin, fmax, height) if log_f else np.linspace(0, fmax, height)
    rows = np.stack([np.interp(ys, f, S[:, j]) for j in range(S.shape[1])], 1)  # (height, T)
    T = rows.shape[1]
    xs = np.linspace(0, T - 1, width)
    img = np.stack([np.interp(xs, np.arange(T), rows[r]) for r in range(height)])[::-1]
    im = Image.fromarray(_cmap(img))
    d = ImageDraw.Draw(im)
    dur = len(np.atleast_1d(x if np.ndim(x) == 1 else x[0])) / sr
    if marks is not None:
        for m in marks:
            px = int(m / dur * width)
            d.line([(px, 0), (px, 10)], fill=mark_color, width=1)
    for fr in (100, 300, 1000, 3000, 10000):
        if fr < fmax:
            py = height - 1 - int(np.log(fr / fmin) / np.log(fmax / fmin) * (height - 1)) if log_f else height - 1 - int(fr / fmax * height)
            d.line([(0, py), (6, py)], fill=(255, 255, 255))
            d.text((8, py - 5), f'{fr}', fill=(255, 255, 255))
    for s in range(0, int(dur) + 1, 5):
        px = int(s / dur * width)
        d.line([(px, height - 6), (px, height - 1)], fill=(255, 255, 255))
        d.text((px + 2, height - 14), f'{s}s', fill=(255, 255, 255))
    if title:
        d.text((width // 2 - 60, 2), title, fill=(255, 255, 255))
    im.save(path)
    return path


def stack(paths, out, gap=4):
    ims = [Image.open(p).convert('RGB') for p in paths]
    w = max(i.width for i in ims)
    h = sum(i.height for i in ims) + gap * (len(ims) - 1)
    sheet = Image.new('RGB', (w, h), (20, 20, 20))
    y = 0
    for i in ims:
        sheet.paste(i, (0, y))
        y += i.height + gap
    sheet.save(out)
    return out
