"""kit_audio.sfx - the SFX library front door.

    from kit_audio import sfx
    sfx.names()                         # every registered name (including aliases)
    x = sfx.make('whoosh_fast', seed=3) # np array, mono (n,) or stereo (2,n) 44.1 kHz, peak ~ -1..-2 dBFS
    sfx.info('boom')                    # {'cat':..., 'desc':..., 'rel_db':...}
    sfx.render_all('out_dir')           # one wav per effect (for audition / evidence)
"""
from __future__ import annotations

from pathlib import Path

import numpy as np

from . import dsp
from .sfx_core import REG
from . import sfx_fx1, sfx_fx2  # noqa: F401  (registers effects)


def names(cat=None, primary=True):
    out = []
    seen = set()
    for k, v in REG.items():
        if cat and v['cat'] != cat:
            continue
        if primary and v['fn'].__name__ != k:
            continue
        if id(v) in seen and primary:
            continue
        out.append(k)
    return sorted(out)


def categories():
    return sorted({v['cat'] for v in REG.values()})


def info(name):
    v = REG[name]
    return dict(name=v['fn'].__name__, cat=v['cat'], desc=v['desc'], rel_db=v['rel_db'])


def make(name, seed=1, **kw):
    """Render effect `name` (a function of seed + keyword params only)."""
    return REG[name]['fn'](seed=seed, **kw)


def as_stereo(x):
    x = np.asarray(x, float)
    return np.stack([x, x]) if x.ndim == 1 else x


def render_all(out_dir, seed=1):
    out_dir = Path(out_dir)
    res = {}
    for n in names():
        x = make(n, seed)
        dsp.write_wav(out_dir / f'{n}.wav', x)
        xs = as_stereo(x)
        res[n] = dict(cat=REG[n]['cat'], dur=round(xs.shape[1] / dsp.SR, 3), peak_db=round(dsp.sample_peak_db(xs), 2),
                      lufs=round(dsp.lufs(xs), 1))
    return res
