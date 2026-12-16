"""Mix for the 'USSR 1991' Short (round 7): the user's own voice tracks + music bed + layered SFX, mastered by measurement.

python scripts/mix2.py [--film coup]        -> out/coup/mix2.wav (48 kHz stereo, -14 LUFS, TP <= -1 dBTP) and out/coup/mix2_report.json

Reads src/films/coup/sound2.json (see the keys there). Voice = public/coup/voice_N.wav + voice_C.wav + voice_G.wav ONLY
(summed; Colonel a little forward, the General gets a subtle radio hiss/crackle gated to his speech). No other voice audio.

Events are objects: file (public/coup/sfx), at (seconds or a word: "went", "went#1", "went.e", +/- offset), peak (offset of
the file's peak that lands on `at`, default 0), until (loop/trim to this time), loop, gain (dB), ramp_to (dB at the end),
fadein/fade (s), duck (dB the event sinks while the voice speaks; sidechain-style), wide (small stereo width).
The music bed sits bed_under LU below the voice and does not duck, as in mix.py.
"""
import os as _os, sys as _sys
_sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__)))
import json, re, subprocess, sys  # noqa: E402
import numpy as np  # noqa: E402
from _common import Film, ff, loud  # noqa: E402

SR = 48000
f = Film('coup')
S = f.read_json('sound2.json')
WORDS = f.read_json('words.json')


def when(v):
    if isinstance(v, (int, float)):
        return float(v)
    m = re.fullmatch(r'(.+?)(?:#(\d+))?(\.e)?([+-]\d*\.?\d+)?', str(v).strip())
    if not m:
        sys.exit(f'"{v}" is neither seconds nor a word')
    w, n, end, off = m.group(1), int(m.group(2) or 0), bool(m.group(3)), float(m.group(4) or 0)
    if w == 'last':
        return WORDS[-1]['e'] + off
    hits = [x for x in WORDS if x['w'] == w]
    if n >= len(hits):
        sys.exit(f'"{w}" (#{n}) is not in words.json')
    return (hits[n]['e'] if end else hits[n]['s']) + off


END = when(S['end'])
NEND = int(round(END * SR))
LUFS, CEIL = float(S.get('lufs', -14)), float(S.get('ceiling_db', -1.0))


def load(path, af='', stereo=False):
    cmd = ['ffmpeg', '-v', 'error', '-i', str(path)] + (['-af', af] if af else []) + ['-ar', str(SR), '-ac', '2' if stereo else '1', '-f', 'f32le', '-']
    a = np.frombuffer(subprocess.run(cmd, capture_output=True, check=True).stdout, dtype='<f4').astype(float)
    return a.reshape(-1, 2).T if stereo else a


def fit(a, n=NEND):
    out = np.zeros(a.shape[:-1] + (n,))
    m = min(n, a.shape[-1])
    out[..., :m] = a[..., :m]
    return out


def write_wav(path, x):
    """Float 32-bit stereo/mono wav through ffmpeg (no precision loss before the master)."""
    raw = np.ascontiguousarray(x.T.astype('<f4')).tobytes()
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', str(x.shape[0]), '-i', '-', '-c:a', 'pcm_f32le', str(path)], input=raw, check=True)


def db(x):
    return 20 * np.log10(np.maximum(x, 1e-9))


def frames_rms(x, hop=480):
    n = len(x) // hop
    return np.sqrt((x[:n * hop].reshape(n, hop) ** 2).mean(1))


def smooth_env(act, attack_s, release_s, look_s, hop=480):
    """act per hop (0/1) -> smoothed 0..1 per sample (attack/release one-pole, shifted earlier by look_s)."""
    dt = hop / SR
    ka, kr = 1 - np.exp(-dt / attack_s), 1 - np.exp(-dt / release_s)
    out = np.zeros(len(act))
    y = 0.0
    for i, a in enumerate(act):
        y += ((ka if a > y else kr) * (a - y))
        out[i] = y
    sh = int(round(look_s / dt))
    if sh:
        out = np.concatenate([out[sh:], np.zeros(sh)])
    return np.repeat(out, hop)


def master(pre, dst):
    m = loud(pre)
    gain = LUFS - float(m['input_i'])
    limit = CEIL - 0.5
    for _ in range(8):
        ff(['-i', str(pre), '-af', f'volume={gain:.2f}dB,alimiter=limit={10 ** (limit / 20):.4f}:attack=2:release=60:level=false', '-c:a', 'pcm_s24le', str(dst)])
        m2 = loud(dst)
        miss, over = LUFS - float(m2['input_i']), float(m2['input_tp']) - CEIL
        if abs(miss) < 0.3 and over <= 0:
            break
        gain += miss * 1.3 if miss > 0 else miss
        if over > 0:
            limit -= over + 0.1
    return m2


def main():
    pub = f.pub
    eq = S.get('voice_eq') or ''
    # ---- the user's voice: N + C + G tracks only
    tr = {k: fit(load(pub / f'voice_{k}.wav', eq)) * 10 ** (S['tracks'].get(k, 0) / 20) for k in 'NCG'}
    hop = 480
    # speech activity of the whole voice (for ducking) and of G (for the radio gate)
    vsum = tr['N'] + tr['C'] + tr['G']
    r = db(frames_rms(vsum, hop))
    act = (r > r.max() - 32).astype(float)
    # fill very short gaps (< 120 ms) so SFX do not pump between syllables
    k = 12
    act = np.convolve(act, np.ones(k), 'same') > 0
    env_voice = smooth_env(act.astype(float), 0.015, 0.22, 0.04, hop)
    env_voice = fit(env_voice[None])[0]
    # radio character for the General: light hiss + crackle, gated to his speech, far under the speech
    rg = S.get('radio_G', {})
    g = tr['G']
    gr = db(frames_rms(g, hop))
    gact = (gr > gr.max() - 34).astype(float)
    genv = fit(smooth_env((np.convolve(gact, np.ones(8), 'same') > 0).astype(float), 0.01, 0.12, 0.0, hop)[None])[0]
    gl = float(np.sqrt((g[genv > 0.5] ** 2).mean()))
    rs = np.random.default_rng(7)
    hiss = np.fft.irfft(np.fft.rfft(rs.standard_normal(NEND)) * ((np.fft.rfftfreq(NEND, 1 / SR) > 500) & (np.fft.rfftfreq(NEND, 1 / SR) < 3800)), NEND)
    hiss = hiss / hiss.std() * gl * 10 ** (rg.get('hiss_db', -30) / 20)
    crk = np.zeros(NEND)
    n_ck = int(rg.get('crackles_per_s', 12) * END)
    for p in rs.integers(0, NEND - 200, n_ck):
        crk[p:p + 90] += rs.standard_normal(90) * np.exp(-np.arange(90) / 14) * rs.uniform(0.3, 1)
    crk = crk / (np.abs(crk).max() + 1e-9) * gl * 10 ** (rg.get('crackle_db', -24) / 20) * 5
    tr['G'] = g + (hiss + crk) * genv
    voice = tr['N'] + tr['C'] + tr['G']
    voice_st = np.stack([voice, voice])
    vI = float(loud_arr(voice, 'voice_ref.wav')['input_i'])

    # ---- music bed
    bed = np.zeros((2, NEND))
    if S.get('music'):
        mus = load(pub / S['music'], stereo=True)
        st = int(S.get('music_start', 0) * SR)
        mus = fit(mus[:, st:])
        mI = float(loud_arr_st(mus, 'music_ref.wav')['input_i'])
        mg = (vI - S.get('bed_under', 25)) - mI
        t = np.arange(NEND) / SR
        fa = np.clip(t / 0.12, 0, 1) * np.clip((END - t) / 0.8, 0, 1)
        bed = mus * 10 ** (mg / 20) * fa
        print(f'voice {vI:.1f} LUFS, music {mI:.1f} -> bed {mg:+.1f} dB ({S.get("bed_under", 25)} LU under)')

    # ---- SFX
    fx = np.zeros((2, NEND))
    rep = []
    for ev in S['events']:
        a = load(pub / 'sfx' / ev['file'])
        at = when(ev['at'])
        pk = float(ev.get('peak', 0))
        start = at - pk
        end = when(ev['until']) if 'until' in ev else start + len(a) / SR
        n = int(round((end - start) * SR))
        if ev.get('loop'):
            a = np.tile(a, int(np.ceil(n / len(a))))[:n]
        else:
            a = fit(a, n) if 'until' in ev else a
            n = len(a)
        t = np.arange(n) / SR
        g0 = ev.get('gain', 0)
        gdb = np.linspace(g0, ev.get('ramp_to', g0), n)
        e = a * 10 ** (gdb / 20)
        fi, fo = ev.get('fadein', 0.002), ev.get('fade', 0.01)
        e = e * np.clip(t / max(fi, 1e-4), 0, 1) * np.clip((n / SR - t) / max(fo, 1e-4), 0, 1)
        i0 = int(round(start * SR))
        # place (clip at film edges)
        s0, d0 = max(0, -i0), max(0, i0)
        m = min(n - s0, NEND - d0)
        if m <= 0:
            continue
        seg = e[s0:s0 + m]
        # sidechain-style duck from the voice envelope
        dk = ev.get('duck', S.get('duck_default_db', 8))
        seg = seg * 10 ** (-dk * env_voice[d0:d0 + m] / 20)
        if ev.get('wide'):
            dl = int(0.011 * SR)
            R = np.concatenate([np.zeros(dl), seg[:-dl]])
            L, Rr = seg * 0.85 + R * 0.15, R * 0.85 + seg * 0.15
        else:
            L = Rr = seg
        fx[0, d0:d0 + m] += L
        fx[1, d0:d0 + m] += Rr
        # report: speech/SFX ratio over the event's frames where the voice is active
        v = voice[d0:d0 + m]
        act_s = env_voice[d0:d0 + m] > 0.5
        sp_rms = float(np.sqrt((v[act_s] ** 2).mean())) if act_s.sum() > 480 else None
        fx_rms = float(np.sqrt((seg[act_s] ** 2).mean())) if act_s.sum() > 480 else None
        pk_db = float(db(np.abs(seg).max()))
        rep.append({'id': ev.get('id'), 'file': ev['file'], 'start': round(start, 3), 'peak_at': round(at, 3), 'end': round(start + m / SR, 3),
                    'gain_db': g0, 'ramp_to': ev.get('ramp_to'), 'duck_db': dk, 'sfx_peak_dbfs': round(pk_db, 1),
                    'speech_overlap_s': round(act_s.sum() / SR, 2),
                    'speech_minus_sfx_db': None if sp_rms is None or fx_rms < 1e-7 else round(float(db(sp_rms) - db(fx_rms)), 1)})
    mix = voice_st + bed + fx
    pre = f.out / 'mix2_pre.wav'
    write_wav(pre, mix)
    m2 = master(pre, f.out / 'mix2.wav')
    # final gain applied by the master (to express the report in final-mix terms)
    print(f"mix2 {m2['input_i']} LUFS (target {LUFS}), {m2['input_tp']} dBTP (ceiling {CEIL}), LRA {m2['input_lra']} -> {f.out / 'mix2.wav'}")
    json.dump({'master': m2, 'voice_lufs_pre': vI, 'events': rep}, open(f.out / 'mix2_report.json', 'w'), indent=1)
    for r_ in rep:
        print(f"  {r_['start']:7.2f}-{r_['end']:6.2f} {r_['id']:26s} sfx pk {r_['sfx_peak_dbfs']:6.1f} dBFS  speech-sfx in overlap {r_['speech_minus_sfx_db']} dB ({r_['speech_overlap_s']} s)")
    # stems for verification
    np.save(f.out / 'stem_voice.npy', voice.astype('f4'))
    np.save(f.out / 'stem_fx.npy', fx.astype('f4'))
    np.save(f.out / 'stem_bed.npy', bed.astype('f4'))


def loud_arr(x, name):
    p = f.out / name
    write_wav(p, np.stack([x]))
    return loud(p)


def loud_arr_st(x, name):
    p = f.out / name
    write_wav(p, x)
    return loud(p)


if __name__ == '__main__':
    main()
