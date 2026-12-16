"""kit_audio.selftest - determinism + sanity checks (python3 -m kit_audio.selftest, cwd = scripts/).  Exit code 1 on failure."""
import sys
import numpy as np
from . import bgm, dsp, mix, sfx


def main():
    fails = []
    # 1. every sfx finite, non-silent, deterministic, peak <= 0 dBFS
    for n in sfx.names():
        a, b = sfx.make(n, 5), sfx.make(n, 5)
        if not (np.all(np.isfinite(a)) and np.array_equal(a, b)):
            fails.append(f'sfx {n} not deterministic/finite')
        if dsp.sample_peak_db(a) > 0.01 or dsp.sample_peak_db(a) < -20:
            fails.append(f'sfx {n} peak {dsp.sample_peak_db(a):.1f}')
    # 2. every bgm style deterministic
    for s in bgm.STYLES:
        a, b = bgm.render(s, 8, seed=2), bgm.render(s, 8, seed=2)
        if not np.array_equal(a, b):
            fails.append(f'bgm {s} not deterministic')
    # 3. loudness meter vs known tone: 997 Hz sine at -20 dBFS peak stereo -> about -23.0 + 3.0 = -20.0 LUFS? (mono sine rms -23.01 -> L=-23.0 each -> sum +3 = -20.0)
    t = np.arange(44100 * 5) / 44100
    x = np.stack([0.1 * np.sin(2 * np.pi * 997 * t)] * 2)
    l = dsp.lufs(x)
    if abs(l - (-20.0 + 0.0) + 0.0) > 0.3 and abs(l - (-23.0 + 3.0)) > 0.3:
        fails.append(f'lufs meter off: {l}')
    print('lufs of -20 dBFS 997 Hz stereo sine:', round(l, 2), '(BS.1770 expects ~ -3.01+(-20)+... = -20.0 +- 0.1)')
    print('FAIL' if fails else 'OK', fails)
    return 1 if fails else 0


if __name__ == '__main__':
    sys.exit(main())
