"""BGM + SFX + mix for 'Almost History: Titanic Head-On' (63.9 s Short). numpy only, everything synthesised, no samples.

python3 scripts/tit_audio.py
  -> out/titanic/mix.wav (stereo 44.1 kHz 16 bit, exactly DURATION long), bgm.wav, sfx_only.wav, voice_only.wav,
     mix_report.txt, mix_spec.png, and src/films/titanic/sound.json (every event time used).
The ONLY voice is public/titanic/voice.wav (light compression + 2 dB presence, nothing else). All event times are looked up
from src/films/titanic/words.json by word index (with the word text asserted), so a re-take moves them.
"""
import json, re, subprocess, sys, wave
from pathlib import Path
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'out/titanic'
SR = 44100
WORDS = json.load(open(ROOT / 'src/films/titanic/words.json'))
DURATION = WORDS[-1]['e'] + 0.45
N = int(round(DURATION * SR))
BPM, B = 125, 60 / 125            # beat 0.48 s, bar 1.92 s, grid anchored at t = 0
E8, S16 = B / 2, B / 4
rng_ = np.random.default_rng


def W(i, word):
    """Start time of word #i (text asserted so a re-take that shifts indices fails loudly)."""
    assert WORDS[i]['w'].lower() == word.lower(), (i, word, WORDS[i]['w'])
    return WORDS[i]['s']


def q(t, grid=B):
    return round(t / grid) * grid


# ---------------------------------------------------------------- word-anchored times
T = dict(
    ice1=W(5, 'ice'), into=W(15, 'into'), spotted=W(31, 'spotted'), slammed=W(35, 'slammed'), swerve=W(40, 'swerve'),
    sliced=W(43, 'sliced'), ship=W(49, 'ship'), later=W(53, 'later'), gone=W(58, 'gone'), now=W(59, 'Now'),
    what=W(63, 'What'), speed=W(74, 'speed'), here=W(79, 'Here'), ice2=W(95, 'ice'), walls=W(101, 'walls'),
    swerving=W(102, 'Swerving'), six=W(105, 'six'), under=W(114, 'under'), but=W(115, 'But'), crushes=W(119, 'crushes'),
    first=W(121, 'first'), two=W(122, 'two'), slam=W(131, 'slam'), shut=W(132, 'shut'), lock=W(134, 'lock'),
    in2=W(138, 'In'), crash=W(144, 'crash'), flies=W(147, 'flies'), across=W(148, 'across'), deck=W(150, 'deck'),
    folds=W(154, 'folds'), can=W(158, 'can'), and2=W(159, 'and'), nothing=W(161, 'nothing'), the=W(162, 'The'),
    survive=W(170, 'survive'), movie=W(182, 'movie'), safety=W(185, 'safety'), ship2=W(191, 'ship'),
    lastend=WORDS[-1]['e'])


# ---------------------------------------------------------------- DSP helpers
def tt(d):
    return np.arange(int(round(d * SR))) / SR


def noise(d, seed):
    return rng_(seed).standard_normal(int(round(d * SR)))


def ffilt(x, lo=None, hi=None, order=2):
    """Zero-phase FFT band filter (Butterworth-like magnitude)."""
    n = len(x)
    nf = n + 8192
    X = np.fft.rfft(x, nf)
    f = np.maximum(np.fft.rfftfreq(nf, 1 / SR), 1e-3)
    g = np.ones_like(f)
    if lo:
        g /= np.sqrt(1 + (lo / f) ** (2 * order))
    if hi:
        g /= np.sqrt(1 + (f / hi) ** (2 * order))
    return np.fft.irfft(X * g, nf)[:n]


def db(x):
    return 20 * np.log10(np.maximum(x, 1e-9))


def mtof(m):
    return 440.0 * 2 ** ((np.asarray(m, float) - 69) / 12)


def fadeout(x, s=0.01):
    x = x.copy()
    k = min(len(x), int(s * SR))
    if k:
        x[-k:] *= np.linspace(1, 0, k)
    return x


def fadein(x, s=0.002):
    x = x.copy()
    k = min(len(x), int(s * SR))
    if k:
        x[:k] *= np.linspace(0, 1, k)
    return x


def smooth_follow(x, a, r):
    """One-pole attack/release follower over an array (per-frame)."""
    y = np.zeros(len(x))
    s = 0.0
    for i, v in enumerate(x):
        s += (a if v > s else r) * (v - s)
        y[i] = s
    return y


def pan2(x, p=0.0):
    a = (p + 1) * np.pi / 4
    return np.stack([x * np.cos(a), x * np.sin(a)])


def put(buf, x, t, g_db=0.0, pan=0.0):
    """Add mono x at time t (s) into stereo buffer."""
    i = int(round(t * SR))
    if i >= buf.shape[1] or i + len(x) <= 0:
        return
    s0 = max(0, -i)
    m = min(len(x) - s0, buf.shape[1] - max(i, 0))
    if m <= 0:
        return
    buf[:, max(i, 0):max(i, 0) + m] += pan2(x[s0:s0 + m] * 10 ** (g_db / 20), pan)


def cut(buf, t0, t1, fade=0.004):
    """Silence everything outside [t0, t1) (hard stop with a tiny fade)."""
    i0, i1 = int(round(t0 * SR)), int(round(t1 * SR))
    buf[:, :i0] = 0
    k = int(fade * SR)
    if i1 < buf.shape[1]:
        buf[:, max(i1 - k, 0):i1] *= np.linspace(1, 0, min(k, i1))
        buf[:, i1:] = 0


# ---------------------------------------------------------------- instruments (all mono, unit-ish peak)
def saw_lp(f, d, cut_hz=800.0, att=0.012, rel=0.03, K=40):
    """Additive saw with a lowpass-ish roll-off (tuba, bassoon, trombone, brass). f may be a scalar or an array (glide)."""
    n = int(round((d + rel) * SR))
    f = np.full(n, float(f)) if np.isscalar(f) else np.interp(np.arange(n), np.linspace(0, n - 1, len(f)), f)
    p = np.cumsum(2 * np.pi * f / SR)
    fm = float(f.mean())
    out = np.zeros(n)
    for k in range(1, int(min(K, 9000 / fm)) + 1):
        out += np.sin(k * p) / k / np.sqrt(1 + (k * fm / cut_hz) ** 4)
    t = np.arange(n) / SR
    env = np.clip(t / att, 0, 1) * np.clip((d + rel - t) / rel, 0, 1)
    return out * env


def pluck(m, d=0.24, br=1.0):
    f = float(mtof(m))
    t = tt(d + 0.12)
    out = np.zeros(len(t))
    for k in range(1, 8):
        out += np.sin(2 * np.pi * k * f * t) / k ** 1.15 * np.exp(-t / (0.16 / (1 + 0.8 * (k - 1) * br)))
    out += noise(len(t) / SR, int(f) + 3)[:len(t)] * np.exp(-t / 0.002) * 0.15
    return fadeout(out, 0.03) * np.clip(t / 0.001, 0, 1)


def marimba(m, d=0.3):
    f = float(mtof(m))
    t = tt(d + 0.15)
    tau = 0.38 * (220 / f) ** 0.25
    out = np.sin(2 * np.pi * f * t) * np.exp(-t / tau) + 0.4 * np.sin(2 * np.pi * 3.98 * f * t) * np.exp(-t / 0.045) \
        + 0.12 * np.sin(2 * np.pi * 9.2 * f * t) * np.exp(-t / 0.015)
    return fadeout(out, 0.05) * np.clip(t / 0.001, 0, 1)


def woodblock(f=900.0, seed=1):
    t = tt(0.16)
    out = np.sin(2 * np.pi * f * t) * np.exp(-t / 0.018) + 0.4 * np.sin(2 * np.pi * f * 1.5 * t) * np.exp(-t / 0.01)
    out += ffilt(noise(0.16, seed), 1000, 4000) * np.exp(-t / 0.004) * 0.5
    return fadeout(out, 0.02)


def clave(seed=2):
    t = tt(0.12)
    return fadeout((np.sin(2 * np.pi * 2500 * t) + 0.5 * np.sin(2 * np.pi * 3300 * t)) * np.exp(-t / 0.018), 0.01)


def shaker(seed=3, d=0.12):
    t = tt(d)
    x = ffilt(noise(d, seed), 4500, None)
    return fadeout(x * np.clip(t / 0.012, 0, 1) * np.exp(-t / 0.04), 0.01)


def kick(f0=48):
    t = tt(0.3)
    p = np.cumsum(2 * np.pi * (f0 + 110 * np.exp(-t / 0.03)) / SR)
    return fadeout(np.sin(p) * np.exp(-t / 0.13) + ffilt(noise(0.3, 5), 800, 3000) * np.exp(-t / 0.003) * 0.4, 0.02)


def snare(seed=6, d=0.22):
    t = tt(d)
    return fadeout(ffilt(noise(d, seed), 1200, 7000) * np.exp(-t / 0.085) + 0.6 * np.sin(2 * np.pi * 190 * t) * np.exp(-t / 0.05), 0.02)


def tom(f=120.0):
    t = tt(0.35)
    p = np.cumsum(2 * np.pi * f * (1 + 0.4 * np.exp(-t / 0.04)) / SR)
    return fadeout(np.sin(p) * np.exp(-t / 0.15), 0.03)


def cymbal(d=1.0, seed=7, hi_cut=4500):
    t = tt(d)
    return fadeout(ffilt(noise(d, seed), hi_cut, None) * np.exp(-t / (d / 4)) * np.clip(t / 0.003, 0, 1), 0.03)


def bell(m, d=1.2, bright=1.0):
    f = float(mtof(m))
    t = tt(d)
    out = np.zeros(len(t))
    for r, a in zip([1, 2.0, 2.76, 4.07, 5.43], [1, .6, .5, .3 * bright, .2 * bright]):
        if f * r < 15000:
            out += a * np.sin(2 * np.pi * f * r * t) * np.exp(-t / (d / 3.5 / np.sqrt(r)))
    return fadeout(out * np.clip(t / 0.001, 0, 1), 0.04)


def brass(m, d=0.2, bright=1.0):
    return saw_lp(float(mtof(m)), d, 1500 * bright, 0.018, 0.04) + 0.35 * saw_lp(float(mtof(m)) * 1.002, d, 3500 * bright, 0.012, 0.04)


def slide_whistle(d=0.55):
    t = tt(d)
    f = np.where(t < 0.2, 2300 * np.exp(-t / 0.2 * np.log(2300 / 500)), 500 * np.exp((t - 0.2) / 0.3 * np.log(2800 / 500)))
    f = f * (1 + 0.012 * np.sin(2 * np.pi * 9 * t))
    p = np.cumsum(2 * np.pi * f / SR)
    return fadeout((np.sin(p) + 0.12 * np.sin(2 * p)) * np.clip(t / 0.01, 0, 1) * np.exp(-np.maximum(t - 0.4, 0) / 0.05), 0.02)


# ---------------------------------------------------------------- voice
def load_voice():
    cmd = ['ffmpeg', '-v', 'error', '-i', str(ROOT / 'public/titanic/voice.wav'), '-ar', str(SR), '-ac', '1', '-f', 'f32le', '-']
    a = np.frombuffer(subprocess.run(cmd, capture_output=True, check=True).stdout, dtype='<f4').astype(float)
    out = np.zeros(N)
    m = min(N, len(a))
    out[:m] = a[:m]
    return out


def process_voice(v):
    """Light compression (2.2:1, 5 ms frames) + 2 dB presence bell at ~3 kHz. Nothing else."""
    hop = 220
    n = len(v) // hop
    r = db(np.sqrt((v[:n * hop].reshape(n, hop) ** 2).mean(1)))
    act = r > r.max() - 35
    ref = np.percentile(r[act], 85)
    thr = ref - 3
    gr = -np.maximum(r - thr, 0) * (1 - 1 / 2.2)
    gr = -smooth_follow(-gr, 1 - np.exp(-hop / SR / 0.008), 1 - np.exp(-hop / SR / 0.09))
    g = np.interp(np.arange(len(v)), (np.arange(n) + .5) * hop, gr)
    y = v * 10 ** (g / 20)
    nf = len(y) + 8192
    Y = np.fft.rfft(y, nf)
    f = np.maximum(np.fft.rfftfreq(nf, 1 / SR), 1)
    Y *= 10 ** (2.0 * np.exp(-0.5 * (np.log2(f / 3000) / 0.9) ** 2) / 20)
    return np.fft.irfft(Y, nf)[:len(y)]


def voice_env(v):
    """0..1 speech-activity envelope per sample (short gaps filled, 15 ms attack, 220 ms release, 40 ms look-ahead)."""
    hop = 441
    n = len(v) // hop
    r = db(np.sqrt((v[:n * hop].reshape(n, hop) ** 2).mean(1)))
    act = (r > r.max() - 32).astype(float)
    act = (np.convolve(act, np.ones(12), 'same') > 0).astype(float)
    dt = hop / SR
    e = smooth_follow(act, 1 - np.exp(-dt / 0.015), 1 - np.exp(-dt / 0.22))
    sh = 4
    e = np.concatenate([e[sh:], np.zeros(sh)])
    out = np.zeros(len(v))
    out[:n * hop] = np.repeat(e, hop)
    return out, None


# ---------------------------------------------------------------- BGM
def mk_bgm(lead_rest_seed=11):
    secs = {}      # name -> (stereo buffer, t0, t1)
    acc = np.zeros((2, N))   # accents with fixed level vs voice (crash, tock, stinger); levels are rel. dB, scaled later
    ev = []        # bgm sound.json notes of interest

    def new():
        return np.zeros((2, N))

    # ---- 1. sneaky A-minor intro 0 -> "Now"
    s1 = new()
    chords1 = [(45, 57, 60, 64), (45, 57, 60, 64), (50, 57, 62, 65), (52, 56, 59, 64)]
    pats = [[69, None, 72, None, 76, None, 72, None], [69, 72, None, 69, 72, None, 76, None],
            [74, None, 77, None, 81, None, 77, 74], [76, None, 80, None, 83, None, 80, None]]
    k = 0
    while k * E8 < T['now']:
        te = k * E8
        bar = int(te // (4 * B))
        r, c1, c2, c3 = chords1[bar % 4]
        j = k % 8
        pat = pats[bar % 4] if bar % 4 >= 2 else pats[bar % 2]
        if pat[j] is not None:
            put(s1, pluck(pat[j], 0.12, 1.2), te, -2, 0.25)
        if j == 0:
            put(s1, saw_lp(mtof(r - 12), 0.2, 650), te, -2)
        if j == 4:
            put(s1, saw_lp(mtof(r - 12 + (7 if bar % 2 else 0)), 0.2, 650), te, -3)
        if j in (2, 6):
            for c in (c1, c2, c3):
                put(s1, pluck(c - 12 + 12, 0.07, 1.5), te, -11, -0.1)
        if j % 2 == 1:
            put(s1, shaker(20 + k), te, -12, -0.4)
        if j in (3, 7):
            put(s1, woodblock(1050 if j == 3 else 880, 30 + k), te, -10, 0.4)
        k += 1
    cut(s1, 0, T['now'])
    secs['1_sneaky_intro'] = (s1, 0.0, T['now'])

    # ---- 2. after the scratch: silence until "What", then sparse tense bed until "Here"
    s2 = new()
    notes = [57, 63, 57, 56, 57, 63, 62, None]
    t = q(T['what'] + 0.2)
    i = 0
    while t < T['here'] - 0.02:
        m = notes[i % len(notes)]
        if m is not None and t < T['here'] - 0.5:
            put(s2, pluck(m, 0.14, 1.0), t, -2, 0.1)
        if i % 8 == 0:
            put(s2, saw_lp(mtof(33), 0.3, 400), t, -6)
        if i % 4 == 2:
            put(s2, woodblock(700, 40 + i), t, -14, 0.3)
        i += 1
        t += B
    for j, m in enumerate([57, 60, 64, 69]):      # tiny rising run into "Here"
        put(s2, pluck(m, 0.08, 1.2), T['here'] - 4 * S16 + j * S16, -4, 0.2)
    cut(s2, T['what'], T['here'])
    secs['2_sparse_tense'] = (s2, T['what'], T['here'])

    # ---- 3. science-explainer groove "Here" -> "In" (C major), minor wobble Swerving..But, fill into "slam"
    s3 = new()
    maj = [(48, (60, 64, 67)), (45, (57, 60, 64)), (41, (57, 60, 65)), (43, (59, 62, 67))]      # C Am F G
    mnr = [(45, (57, 60, 64)), (50, (62, 65, 69)), (45, (57, 60, 64)), (40, (56, 59, 64))]       # Am Dm Am E
    swell_t, sad_t = T['swerving'], T['but']
    t_end3 = T['in2']
    fill0 = T['slam'] - 8 * S16
    k = int(np.ceil((T['here'] - 1e-6) / E8))
    while k * E8 < t_end3 - 0.01:
        te = k * E8
        if te >= t_end3 - 0.0:
            break
        bar = int(te // (4 * B))
        minor = swell_t <= te < sad_t
        r, tones = (mnr if minor else maj)[bar % 4]
        j = k % 8
        # bouncy pluck bass (syncopated)
        bass = {0: 0, 3: 12, 4: 7, 6: 12, 7: 7}
        if j in bass:
            put(s3, pluck(r + bass[j], 0.16, 0.5), te, -1, 0)
        # marimba syncopated 8ths: hits at 0,3,5,6,7
        mh = {0: 0, 3: 2, 5: 1, 6: 2, 7: 0}
        if j in mh and not (fill0 <= te < T['slam']):
            nt = tones[mh[j]] + 12 + (12 if j == 7 else 0)
            put(s3, marimba(nt, 0.2), te, -1.5, -0.3)
        if j in (0, 3, 6):                       # clave tresillo
            put(s3, clave(), te, -13, 0.35)
        if j in (0, 4) and not (fill0 <= te < T['slam']):
            put(s3, kick(), te, -5, 0)
        if j in (2, 6):
            put(s3, woodblock(1150 if j == 2 else 900, 60 + k), te, -11, 0.45)
        put(s3, shaker(70 + k), te, -14 if j % 2 else -17, -0.45)
        k += 1
    put(s3, kick(), T['here'], -3)
    for m in (60, 64, 67, 72):
        put(s3, marimba(m + 12, 0.4), T['here'], -4, -0.2)
    put(s3, woodblock(1000, 99), T['here'], -8, 0.4)
    # rise: marimba arpeggio at "Swerving", then a sad trombone slide under the six-flood part
    for j, m in enumerate([57, 60, 64, 69, 72, 76, 81, 84]):
        put(s3, marimba(m, 0.15), swell_t + j * S16, -2, -0.2 + 0.05 * j)
    st = q(34.5)
    for j, m in enumerate([58, 57, 56]):
        put(s3, saw_lp(mtof(m), 0.38, 900, 0.03, 0.05), st + j * B, -4, 0.1)
    d_last = T['but'] - 0.1 - (st + 3 * B)
    tl = tt(d_last)
    f = mtof(55) * np.exp(-tl / d_last * 0.28) * (1 + 0.015 * np.sin(2 * np.pi * 5.5 * tl) * np.clip(tl / 0.4, 0, 1))
    put(s3, saw_lp(f, d_last, 800, 0.05, 0.08), st + 3 * B, -4, 0.1)
    # bright major again at "But" + cymbal
    for m in (60, 64, 67, 72):
        put(s3, marimba(m + 12, 0.45), T['but'], -3, -0.2)
    put(s3, cymbal(0.7, 8), T['but'], -9, 0.2)
    put(s3, kick(), T['but'], -3)
    # drum fill into "slam"
    for j in range(8):
        put(s3, snare(100 + j, 0.12), fill0 + j * S16, -9 + j * 1.3, 0.1)
        if j in (4, 6, 7):
            put(s3, tom(180 - 25 * (j - 4)), fill0 + j * S16, -8, -0.3 + 0.3 * (j - 4) / 3)
    put(s3, kick(), T['slam'], -2)
    put(s3, cymbal(0.9, 9), T['slam'], -8, 0)
    for m in (48, 60, 67, 72):
        put(s3, brass(m, 0.2), T['slam'], -7, 0.2)
    cut(s3, T['here'], t_end3)
    secs['3_explainer_groove'] = (s3, T['here'], t_end3)

    # ---- 3b. build "In" -> crash (rising pizzicato scale + riser noise); stops just before the impact
    s3b = new()
    sc = [60, 62, 64, 65, 67, 69, 71, 72]
    i = 0
    t = T['in2']
    while t < T['crash'] - 0.1 and i < 12:
        put(s3b, pluck(sc[min(i, 7)] + (12 if i >= 7 else 0), 0.1, 1.2), t, -4 + 0.6 * i, 0.1)
        t += E8 if i < 6 else S16
        i += 1
    tr = tt(T['crash'] - 0.1 - T['in2'])
    rz = ffilt(noise(len(tr) / SR, 77), 2500 + 0, None) * (tr / tr[-1]) ** 2.5
    put(s3b, rz, T['in2'], -14)
    cut(s3b, T['in2'], T['crash'] - 0.06)
    secs['3b_build'] = (s3b, T['in2'], T['crash'] - 0.06)

    # ---- 4. cartoon run: bassoon / pizzicato scurrying 16ths from "crash." until "and then"
    s4 = new()
    rr = rng_(4)
    scale = np.array([0, 1, 3, 5, 6, 8, 10, 12])      # silly chromatic-ish minor scale
    pos = 4
    t = T['crash'] + S16
    i = 0
    while t < T['and2'] - 0.02:
        pos = int(np.clip(pos + rr.choice([-2, -1, -1, 1, 1, 2, 3]), 0, len(scale) * 2 - 1))
        m = 48 + scale[pos % 8] + 12 * (pos // 8)
        if i % 2 == 0:
            put(s4, saw_lp(mtof(m), 0.08, 1100, 0.01, 0.03), t, -2, -0.2)
        else:
            put(s4, pluck(m + 12, 0.07, 1.3), t, -2, 0.3)
        if i % 4 == 0:
            put(s4, woodblock(1000 + 100 * (i % 3), 120 + i), t, -11, 0.4)
        i += 1
        t += S16
    for j, m in enumerate([67, 64, 60]):          # tiptoe away, quieter
        put(s4, pluck(m, 0.1, 1.0), T['and2'] + j * 0.15, -8 - 2 * j, 0.1)
    cut(s4, T['crash'], T['nothing'])
    secs['4_cartoon_run'] = (s4, T['crash'], T['nothing'])

    # accents (fixed level relative to voice RMS, dB): crash combo, tock, stinger
    put(acc, slide_whistle(), T['crash'] - 0.0, -4 + 0, 0)
    put(acc, cymbal(1.1, 12, 3500), T['crash'], -2, 0)
    put(acc, tom(60) * 1.2, T['crash'], -2, 0)
    put(acc, woodblock(780, 55), T['nothing'], -3, 0)
    return secs, acc


def mk_bgm5(secs, acc):
    s5 = np.zeros((2, N))
    t0, t1 = T['the'], T['lastend']
    chords = [(48, (60, 64, 67)), (41, (60, 65, 69)), (43, (59, 62, 67)), (48, (60, 64, 67))]
    # chime/bell sweep at the start
    for j, m in enumerate([72, 76, 79, 84]):
        put(s5, bell(m + 12, 1.0), t0 + j * 0.12, -6, -0.3 + 0.2 * j)
    k = int(np.ceil(T['ship'] / E8 - 1e-6))
    roll0 = t1 - 8 * S16
    while k * E8 < t1 - 0.01:
        te = k * E8
        bar = int(te // (4 * B))
        r, tones = chords[bar % 4]
        j = k % 8
        prog = (te - t0) / (t1 - t0)
        beat = j // 2
        if j % 2 == 0:
            put(s5, pluck(r + (0 if beat % 2 == 0 else 7), 0.15, 0.5), te, -1, 0)     # oom-pah pizzicato bass
            put(s5, pluck(r + 12 + (0 if beat % 2 == 0 else 7), 0.1, 0.5), te + 0.0, -9, 0)
        if j in (3, 6) or (j == 0 and te > 54.5):                                   # cheeky brass stabs
            for m in tones:
                put(s5, brass(m + (12 if m < 59 else 0) - 12 + 12, 0.17), te, -6 if j else -8, 0.2)
        if te > 54.5 and j % 2 == 1:
            put(s5, shaker(200 + k), te, -13, -0.4)
        if te > 56.4:                                   # bells arpeggio builds
            put(s5, bell(tones[j % 3] + 24, 0.4, 1.2), te, -10, -0.3)
        if te > 58.0 and j in (0, 4):
            put(s5, kick(), te, -5)
        if te > 58.0 and j in (2, 6):
            put(s5, snare(300 + k), te, -8, 0.1)
        if te > 55.5 and j in (3, 7):
            put(s5, woodblock(1100, 400 + k), te, -12, 0.4)
        k += 1
    for j in range(8):                                  # snare roll into the stinger
        put(s5, snare(500 + j, 0.12), roll0 + j * S16, -12 + 1.6 * j, 0.1)
    ramp = 10 ** (np.linspace(-2.5, 1.5, N) / 20)       # builds
    s5 = s5 * ramp[None]
    cut(s5, t0, t1)
    secs['5_triumphant_outro'] = (s5, t0, t1)
    # stinger at the last word end, rings out to the end of the file
    d = DURATION - t1
    for m in (36, 48, 55, 60, 64, 67, 72):
        put(acc, fadeout(brass(m, d - 0.04, 1.2), 0.15), t1, 0 if m > 40 else -2, 0.1)
    for m in (72, 76, 79, 84):
        put(acc, fadeout(bell(m + 12, d + 0.2), 0.12), t1, -5, -0.3)
    put(acc, fadeout(cymbal(0.9, 14), 0.1), t1, 0 - 3, 0)
    put(acc, kick(), t1, -2)
    return secs, acc


# ---------------------------------------------------------------- SFX
def sfx_horn(d=1.2, f0=68, seed=1):
    t = tt(d)
    f = f0 * (1 - 0.02 * t / d)
    out = np.zeros(len(t))
    for a, r in ((1, 1), (1, 1.007), (.7, 0.994), (.4, 1.5)):
        p = np.cumsum(2 * np.pi * f * r / SR)
        out += a * (2 * ((p / 2 / np.pi) % 1) - 1)
    out = ffilt(out, 40, 900, 3) + 0.18 * ffilt(noise(d, seed), 200, 900) * 0.6
    return out * np.clip(t / 0.1, 0, 1) * np.clip((d - t) / 0.3, 0, 1)


def sfx_clunk(seed=2):
    t = tt(0.4)
    x = ffilt(noise(0.4, seed), 200, 2000) * np.exp(-t / 0.02) + np.sin(2 * np.pi * 160 * t) * np.exp(-t / 0.05) * 0.8
    x += 0.25 * (np.sin(2 * np.pi * 1250 * t) + 0.6 * np.sin(2 * np.pi * 2130 * t)) * np.exp(-t / 0.1)
    t2 = np.clip(t - 0.07, 0, None)
    x += 0.3 * ffilt(noise(0.4, seed + 5), 300, 1500) * np.exp(-t2 / 0.015) * (t > 0.07)
    return fadeout(x, 0.05)


def sfx_bell_clang(f=880.0, d=1.5, seed=3):
    t = tt(d)
    x = np.zeros(len(t))
    for r, a in zip([1, 2.0, 2.76, 4.07, 5.43, 6.8], [1, .7, .6, .45, .3, .2]):
        x += a * np.sin(2 * np.pi * f * r * t + 0.3 * r) * np.exp(-t / (d / 4 / np.sqrt(r)))
    x += 0.5 * ffilt(noise(d, seed), 3000, None) * np.exp(-t / 0.006)
    return fadeout(x, 0.05)


def sfx_wheel(d=1.38, seed=4):
    t = tt(d)
    rate = 10 + 30 * (t / d) ** 1.3
    ph = np.cumsum(rate) / SR
    ci = np.nonzero(np.diff(np.floor(ph)) > 0)[0]
    clicks = np.zeros(len(t))
    cl = tt(0.03)
    cs = ffilt(noise(0.03, seed), 800, 3500) * np.exp(-cl / 0.006) + np.sin(2 * np.pi * 650 * cl) * np.exp(-cl / 0.005)
    for i in ci:
        a = min(len(cs), len(t) - i)
        clicks[i:i + a] += cs[:a] * (0.8 + 0.4 * rng_(i).random())
    wh = ffilt(noise(d, seed + 1), 250, 1800) * (0.6 + 0.4 * np.sin(2 * np.pi * rate * t / 2))
    rum = ffilt(noise(d, seed + 2), 80, 250) * 1.3
    x = (clicks * 1.0 + wh * 0.5 + rum * 0.4) * (0.35 + 0.65 * t / d)
    return x * np.clip(t / 0.03, 0, 1) * np.clip((d - t) / 0.03, 0, 1)


def sfx_ice_scrape(d=1.9, seed=5, tail=0.5, strong=1.0):
    t = tt(d)
    rr = rng_(seed)
    jit = ffilt(rr.standard_normal(len(t)), None, 40) * 12
    f = 2200 + 900 * np.sin(2 * np.pi * 0.9 * t) + 350 * jit
    p = np.cumsum(2 * np.pi * f / SR)
    scr = np.sin(p) + 0.5 * np.sin(2.01 * p) + 0.3 * np.sin(3.02 * p)
    rough = 0.6 + 0.4 * np.sin(2 * np.pi * 70 * t + 3 * jit)
    grind = ffilt(noise(d, seed + 1), 1000, 5500) * rough
    sp = np.zeros(len(t))
    for pos in rr.integers(0, len(t) - 100, int(70 * d)):
        L = 90
        sp[pos:pos + L] += ffilt(rr.standard_normal(L), 5000, None) * np.exp(-np.arange(L) / 18) * rr.uniform(.2, 1.2)
    siz = ffilt(noise(d, seed + 2), 6500, None) * (rr.random(len(t)) < 0.1) * 0.5
    x = 0.55 * scr * rough + 0.8 * grind + 2.5 * sp + siz
    env = np.clip(t / 0.15, 0, 1) * np.where(t < d - tail, 1.0, np.exp(-(t - (d - tail)) / (tail / 4)))
    return x * env


def sfx_groan(d=2.0, f0=95, seed=6, creaks=True):
    t = tt(d)
    f = f0 * (1 - 0.3 * t / d) * (1 + 0.03 * np.sin(2 * np.pi * 5.5 * t))
    p = np.cumsum(2 * np.pi * f / SR)
    g = sum(np.sin(k * p + k) / k ** 1.1 for k in range(1, 9)) * (0.7 + 0.3 * np.sin(2 * np.pi * 3.1 * t))
    x = ffilt(g, 50, 1200)
    if creaks:
        rate = 16 + 8 * np.sin(2 * np.pi * 0.7 * t)
        gate = (np.sin(np.cumsum(2 * np.pi * rate) / SR) > 0.2).astype(float)
        x += 0.8 * ffilt(noise(d, seed), 500, 2600) * ffilt(gate, None, 60) * (0.5 + 0.5 * np.sin(2 * np.pi * 1.3 * t))
    return x * np.clip(t / 0.2, 0, 1) * np.clip((d - t) / 0.25, 0, 1)


def sfx_gurgle(d=2.0, seed=7):
    t = tt(d)
    rr = rng_(seed)
    am = 0.5 + 0.5 * ffilt(rr.standard_normal(len(t)), None, 12) * 3
    x = ffilt(noise(d, seed), 120, 500) * np.clip(am, 0, 1.5)
    for pos in rr.uniform(0, d - 0.15, int(9 * d)):
        tb = tt(0.12)
        f0 = rr.uniform(350, 1000)
        fb = f0 * (1 + 1.2 * tb / 0.12)
        b = np.sin(np.cumsum(2 * np.pi * fb / SR)) * np.exp(-tb / 0.04) * rr.uniform(.4, 1)
        i = int(pos * SR)
        x[i:i + len(b)] += b * 0.7
    return x * np.clip(t / 0.3, 0, 1) * np.clip((d - t) / 0.2, 0, 1)


def sfx_boom(d=1.8, f0=70, f1=26):
    t = tt(d)
    f = f1 + (f0 - f1) * np.exp(-t / 0.25)
    x = np.sin(np.cumsum(2 * np.pi * f / SR)) * np.exp(-t / 0.55) + 0.5 * ffilt(noise(d, 9), None, 140) * np.exp(-t / 0.3)
    return fadeout(x * np.clip(t / 0.004, 0, 1), 0.1)


def sfx_scratch(d=0.52):
    t = tt(d)
    s = 2.4 * np.sin(2 * np.pi * 3.6 * t + 0.4) * (1 + 0.15 * np.sin(2 * np.pi * 9 * t))
    p = np.cumsum(2 * np.pi * 240 * s / SR)
    x = sum(np.sin(k * p) / k ** 0.8 for k in range(1, 14))
    x = ffilt(x, 200, 6000) + 0.6 * ffilt(noise(d, 11), 1500, 8000) * np.abs(s) / 2.4
    env = np.clip(np.abs(s) / 0.6, 0, 1) ** 0.7 * np.clip(t / 0.003, 0, 1) * np.clip((d - t) / 0.05, 0, 1)
    return x * env


def sfx_vhs(d=1.32):
    t = tt(d)
    rr = rng_(12)
    cen = 500 * np.exp(t / d * np.log(3600 / 500))
    wh = ffilt(noise(d, 13), 300, 3500)
    wh = wh * (1 + 0.8 * np.sin(np.cumsum(2 * np.pi * cen / 40) / SR * 40)) * 0.5
    f = 180 * np.exp(t / d * np.log(1400 / 180))
    tone = ffilt(2 * (((np.cumsum(f) / SR) % 1)) - 1, 100, 3500) * 0.4
    ch = np.zeros(len(t))
    for pos in np.arange(0.02, d - 0.05, 0.075):
        tc = tt(0.03)
        fc = np.linspace(1500, 3200, len(tc)) * (1 + 0.4 * pos / d)
        c = np.sin(np.cumsum(2 * np.pi * fc / SR)) * np.hanning(len(tc))
        i = int(pos * SR)
        ch[i:i + len(c)] += c * 0.6
    bursts = np.zeros(len(t))
    for pos in rr.uniform(0, d - 0.03, 18):
        i = int(pos * SR)
        L = int(0.02 * SR)
        bursts[i:i + L] += ffilt(rr.standard_normal(L), 2000, None) * np.hanning(L) * 1.2
    x = wh + tone + ch + bursts
    return x * np.clip(t / 0.02, 0, 1) * (0.55 + 0.45 * t / d) * np.clip((d - t) / 0.02, 0, 1)


def sfx_tape_stop():
    t = tt(0.18)
    f = 900 * np.exp(-t / 0.05) + 80
    x = np.sin(np.cumsum(2 * np.pi * f / SR)) * np.exp(-t / 0.07) * 0.7
    x += np.sin(2 * np.pi * 140 * t) * np.exp(-t / 0.02) + ffilt(noise(0.18, 14), 1500, 6000) * np.exp(-t / 0.004)
    return fadeout(x, 0.03)


def sfx_lever(seed=15):
    t = tt(0.5)
    x = ffilt(noise(0.5, seed), 100, 900) * np.exp(-t / 0.025) * 1.5 + np.sin(2 * np.pi * 95 * t) * np.exp(-t / 0.08)
    x += 0.6 * (np.sin(2 * np.pi * 1800 * t) + 0.5 * np.sin(2 * np.pi * 2650 * t)) * np.exp(-t / 0.05) * (t > 0.03)
    return fadeout(x * np.clip(t / 0.001, 0, 1), 0.06)


def sfx_ding(f=2200.0, d=0.6):
    t = tt(d)
    x = (np.sin(2 * np.pi * f * t) + 0.5 * np.sin(2 * np.pi * f * 2.41 * t) + 0.3 * np.sin(2 * np.pi * f * 3.9 * t)) * np.exp(-t / 0.16)
    return fadeout(x * np.clip(t / 0.0007, 0, 1), 0.05)


def sfx_chain(d=0.6, seed=16):
    rr = rng_(seed)
    x = np.zeros(int(d * SR))
    for pos in np.sort(rr.uniform(0, d - 0.08, 16)):
        tc = tt(0.08)
        c = (np.sin(2 * np.pi * rr.uniform(3000, 5800) * tc) + 0.6 * ffilt(rr.standard_normal(len(tc)), 2500, None)) * np.exp(-tc / 0.01)
        i = int(pos * SR)
        x[i:i + len(c)] += c * rr.uniform(.3, 1) * (1 - pos / d * 0.6)
    return x


def sfx_pops(m, seed=17):
    x = marimba(m, 0.12) * 1.0
    x[:int(0.004 * SR)] += ffilt(noise(0.004, seed), 800, 4000)[:int(0.004 * SR)] * 0.5
    return x


def sfx_screech(d=0.65):
    return sfx_ice_scrape(d, 21, tail=0.2) * 0.9


def sfx_bloop(f0, seed=18):
    t = tt(0.26)
    f = f0 * (0.75 + 0.9 * (1 - np.exp(-t / 0.05)))
    x = np.sin(np.cumsum(2 * np.pi * f / SR)) * np.exp(-t / 0.07) + 0.4 * np.sin(2 * np.cumsum(2 * np.pi * f / SR)) * np.exp(-t / 0.03)
    x += 0.2 * ffilt(noise(0.26, seed), 300, 2000) * np.exp(-t / 0.06)
    return fadeout(x * np.clip(t / 0.003, 0, 1), 0.04)


def sfx_crunch(size=1.0, seed=22, d=0.8):
    t = tt(d)
    rr = rng_(seed)
    thud = np.sin(np.cumsum(2 * np.pi * (35 + 60 * np.exp(-t / 0.05)) / SR)) * np.exp(-t / (0.14 * size)) * 1.3
    x = thud + ffilt(noise(d, seed), 120, 5000) * np.exp(-t / 0.05) * 0.8
    for pos in rr.uniform(0, 0.28 * size, int(10 * size)):
        L = int(rr.uniform(0.01, 0.04) * SR)
        i = int(pos * SR)
        x[i:i + L] += ffilt(rr.standard_normal(L), rr.uniform(300, 1500), 6000) * np.hanning(L) * rr.uniform(.3, 1) * 1.2
    return fadeout(x, 0.08)


def sfx_clang(f=210.0, d=1.4, size=1.0, seed=23):
    t = tt(d)
    x = np.zeros(len(t))
    for i, (r, a) in enumerate(zip([1, 1.58, 2.34, 2.86, 3.7, 4.51, 5.9, 7.2], [1, .8, .7, .55, .5, .35, .3, .2])):
        x += a * np.sin(2 * np.pi * f * r * t + i) * np.exp(-t / (d * size / 3 / (1 + 0.35 * i)))
    x += 0.9 * ffilt(noise(d, seed), 800, 5000) * np.exp(-t / 0.025) + 0.7 * np.sin(2 * np.pi * 80 * t) * np.exp(-t / 0.08)
    return fadeout(x * np.clip(t / 0.0008, 0, 1), 0.1)


def sfx_lock(seed=24):
    t = tt(0.4)
    x = (np.sin(2 * np.pi * 2400 * t) * np.exp(-t / 0.006) + ffilt(noise(0.4, seed), 1500, None) * np.exp(-t / 0.003)) * 0.8
    t2 = np.clip(t - 0.13, 0, None)
    x += (t > 0.13) * (0.9 * np.sin(2 * np.pi * 420 * t2) * np.exp(-t2 / 0.03) + 0.5 * ffilt(noise(0.4, seed + 1), 300, 2500) * np.exp(-t2 / 0.01))
    return fadeout(x, 0.05)


def sfx_impact(d=2.6, seed=25):
    t = tt(d)
    rr = rng_(seed)
    x = sfx_boom(d, 60, 24) * 1.3
    x += ffilt(noise(d, seed), 100, 6000) * np.exp(-t / 0.2) * 1.3
    # metal tearing
    f = 1800 * np.exp(-t / 0.5) + 300
    x += 0.5 * np.sin(np.cumsum(2 * np.pi * f * (1 + 0.1 * rr.standard_normal(1)) / SR)) * np.exp(-t / 0.35) * (0.6 + 0.4 * np.sin(2 * np.pi * 45 * t))
    for pos in rr.uniform(0, 0.4, 14):
        L = int(rr.uniform(0.01, 0.05) * SR)
        i = int(pos * SR)
        x[i:i + L] += ffilt(rr.standard_normal(L), 400, 5000) * np.hanning(L) * rr.uniform(.4, 1.1) * 1.5
    # ice chunks rattling after
    for pos in rr.uniform(0.35, 2.2, 55):
        L = int(0.025 * SR)
        i = int(pos * SR)
        x[i:i + L] += (np.sin(2 * np.pi * rr.uniform(1800, 5000) * tt(0.025)) + 0.7 * ffilt(rr.standard_normal(L), 2000, None)) \
            * np.exp(-np.arange(L) / (SR * 0.004)) * rr.uniform(.1, .5) * np.exp(-pos / 1.3)
    # shake rumble
    x += 1.1 * ffilt(noise(d, seed + 1), 30, 130) * (1 + np.sin(2 * np.pi * 24 * t)) / 2 * np.clip((0.9 - t) / 0.9, 0, 1) * np.clip(t / 0.02, 0, 1)
    return fadeout(x, 0.2)


def sfx_bonk(f=700.0, seed=26):
    t = tt(0.5)
    x = np.sin(2 * np.pi * f * t) * np.exp(-t / 0.05) + 0.4 * ffilt(noise(0.5, seed), 800, 4000) * np.exp(-t / 0.005)
    fb = f * 0.6 * (1 + 0.8 * np.sin(2 * np.pi * 2.8 * np.clip(t - 0.03, 0, 0.18)))
    fb = fb * (1 + 0.04 * np.sin(2 * np.pi * 14 * t))
    x += 0.55 * np.sin(np.cumsum(2 * np.pi * fb / SR)) * np.exp(-t / 0.15) * (t > 0.03)
    return fadeout(x, 0.08)


def sfx_oof():
    t = tt(0.3)
    f = 170 - 80 * t / 0.3
    x = ffilt(2 * (((np.cumsum(f) / SR) % 1)) - 1, 100, 900) + 0.25 * ffilt(noise(0.3, 27), 300, 1200)
    return fadeout(x * np.clip(t / 0.02, 0, 1) * np.exp(-t / 0.12), 0.05)


def sfx_tin_fold(d=0.94, seed=28):
    t = tt(d)
    rr = rng_(seed)
    f = 900 * np.exp(t / d * np.log(2700 / 900)) * (1 + 0.03 * np.sin(2 * np.pi * 31 * t))
    sq = np.sin(np.cumsum(2 * np.pi * f / SR)) * (0.5 + 0.5 * np.sin(2 * np.pi * 11 * t)) ** 2
    cr = np.zeros(len(t))
    pos = 0.0
    while pos < d - 0.03:
        L = int(0.015 * SR)
        i = int(pos * SR)
        cr[i:i + L] += ffilt(rr.standard_normal(L), 1500, 5500) * np.exp(-np.arange(L) / (SR * 0.004)) * rr.uniform(.4, 1.2)
        pos += 1 / (14 + 40 * pos / d) * rr.uniform(.5, 1.5)
    x = 0.7 * sq + 1.0 * cr + 0.3 * ffilt(noise(d, seed + 1), 200, 700)
    return x * np.clip(t / 0.03, 0, 1) * (0.5 + 0.5 * t / d) * np.clip((d - t) / 0.03, 0, 1)


def sfx_tin_clink():
    t = tt(0.35)
    return fadeout((np.sin(2 * np.pi * 3100 * t) + 0.6 * np.sin(2 * np.pi * 4750 * t)) * np.exp(-t / 0.08), 0.04)


def sfx_lapping(d=5.0, seed=29, f_am=0.35):
    t = tt(d)
    lap = (0.55 + 0.45 * np.sin(2 * np.pi * f_am * t + 1)) ** 2
    x = ffilt(noise(d, seed), 80, 700) * lap + 0.35 * ffilt(noise(d, seed + 1), 1800, 5000) * lap ** 2
    return x * np.clip(t / 0.3, 0, 1) * np.clip((d - t) / 0.8, 0, 1)


def sfx_gull(f0=1500.0, d=0.55):
    t = tt(d)
    f = f0 * (1 + 0.45 * np.sin(np.pi * np.clip(t / 0.22, 0, 1))) * (1 + 0.02 * np.sin(2 * np.pi * 40 * t))
    f2 = f * (0.8 + 0.5 * np.clip((t - 0.25) / 0.3, 0, 1) * (t > 0.25))
    f = np.where(t < 0.25, f, f2)
    p = np.cumsum(2 * np.pi * f / SR)
    x = np.sin(p) + 0.5 * np.sin(2 * p) + 0.25 * np.sin(3 * p)
    env = np.clip(t / 0.02, 0, 1) * np.where(t < 0.25, 1, np.exp(-(t - 0.25) / 0.12)) * (1 - 0.5 * np.exp(-((t - 0.24) / 0.02) ** 2))
    return fadeout(x * env, 0.03)


def sfx_chime(m=84, d=1.5):
    f = float(mtof(m))
    t = tt(d)
    x = (np.sin(2 * np.pi * f * t) + 0.3 * np.sin(2 * np.pi * 2.0 * f * t) + 0.12 * np.sin(2 * np.pi * 3.01 * f * t)) * np.exp(-t / 0.5)
    return fadeout(x * np.clip(t / 0.01, 0, 1), 0.1)


def sfx_cheer(d=1.4, seed=30):
    t = tt(d)
    rr = rng_(seed)
    x = np.zeros(len(t))
    for fc, bw, a in ((750, 150, 1.0), (1300, 250, 0.8), (2700, 400, 0.45)):
        y = ffilt(ffilt(noise(d, seed + int(fc)), fc - bw, fc + bw, 2), None, None)
        mod = np.clip(0.6 + 0.8 * ffilt(rr.standard_normal(len(t)), None, 18) * 5, 0.1, 2.0)
        x += a * y * mod
    x += 0.5 * ffilt(noise(d, seed + 3), 3000, 8000) * 0.4
    for st in (0.0, 0.12, 0.25):       # a few hoots
        f = (320 + 120 * rr.random()) * (1 + 0.4 * np.clip((t - st) / 0.5, 0, 1))
        x += 0.5 * ffilt(2 * (((np.cumsum(f) / SR) % 1)) - 1, 300, 1500) * (t > st) * np.exp(-np.maximum(t - st, 0) / 0.5) * 0.6
    return x * np.clip(t / 0.12, 0, 1) * np.exp(-np.maximum(t - 0.3, 0) / 0.8) * np.clip((d - t) / 0.2, 0, 1)


def sfx_clack(seed=31):
    t = tt(0.3)
    x = ffilt(noise(0.3, seed), 900, 3800) * np.exp(-t / 0.012) + 0.7 * np.sin(2 * np.pi * 520 * t) * np.exp(-t / 0.015)
    t2 = np.clip(t - 0.035, 0, None)
    x += (t > 0.035) * 0.8 * (ffilt(noise(0.3, seed + 1), 900, 4500) * np.exp(-t2 / 0.01) + 0.6 * np.sin(2 * np.pi * 680 * t2) * np.exp(-t2 / 0.012))
    return fadeout(x, 0.05)


def sfx_stamp():
    t = tt(0.6)
    x = np.sin(np.cumsum(2 * np.pi * (45 + 40 * np.exp(-t / 0.05)) / SR)) * np.exp(-t / 0.12) * 1.2
    x += ffilt(noise(0.6, 32), 150, 900) * np.exp(-t / 0.03) + 0.4 * ffilt(noise(0.6, 33), 1200, 4500) * np.exp(-t / 0.012)
    return fadeout(x, 0.1)


def sfx_sparkle(d=1.48, seed=34):
    t = tt(d)
    rr = rng_(seed)
    x = 0.5 * ffilt(noise(d, seed), 1500, 7000) * np.sin(np.pi * np.clip(t / d, 0, 1)) ** 2 * (1 + 0.5 * np.sin(2 * np.pi * 7 * t))
    pent = np.array([79, 83, 86, 91, 95, 98])
    pos = 0.0
    while pos < d - 0.3:
        m = pent[rr.integers(0, len(pent))] + 0
        tw = tt(0.35)
        f = float(mtof(m))
        x[int(pos * SR):int(pos * SR) + len(tw)] += (np.sin(2 * np.pi * f * tw) * np.exp(-tw / 0.09)
                                                       * (1 - pos / d) ** 1.5 * 0.9)[:len(x) - int(pos * SR)]
        pos += rr.uniform(0.03, 0.09) * (1 + 1.5 * pos / d)
    return x * np.clip(t / 0.1, 0, 1) * np.clip((d - t) / 0.35, 0, 1)


def sfx_waterbed(d, seed=35):
    t = tt(d)
    x = ffilt(noise(d, seed), 60, 450) * (0.6 + 0.4 * np.sin(2 * np.pi * 0.17 * t)) + 0.3 * ffilt(noise(d, seed + 1), 600, 2500) * (0.5 + 0.5 * np.sin(2 * np.pi * 0.3 * t + 2)) ** 2
    return x * np.clip(t / 1.0, 0, 1) * np.clip((d - t) / 0.5, 0, 1)


def build_sfx():
    """Event list: (id, word-anchor key / absolute time, waveform, rel level dB, pan, duck dB, imp?)."""
    E = []

    def add(eid, t, wf, lvl, pan=0.0, duck=5.0, imp=False, var=''):
        E.append(dict(id=eid, t=float(t), wf=wf, lvl=lvl, pan=pan, duck=duck, imp=imp, var=var))

    add('horn_quiet_ice', T['ice1'], sfx_horn(1.2, 74, 1), -20, -0.2, 4, var='f0=74 quiet')
    add('horn_big_swerve', T['swerve'], sfx_horn(1.2, 62, 2), -8, 0.0, 4, var='f0=62 big')
    add('wheel_lock_clunk', T['into'], sfx_clunk(2), -8, 0.1, 0, True)
    for i, (dt, f) in enumerate(((0, 880), (0.5, 988), (1.0, 784))):
        add(f'ship_bell_{i + 1}', T['spotted'] + dt, sfx_bell_clang(f, 1.4, 3 + i), -13, 0.3 - 0.3 * i, 4, True, var=f'{f} Hz')
    add('wheel_spin', T['slammed'], sfx_wheel(T['swerve'] - T['slammed'], 4), -15, -0.2, 6)
    add('ice_scrape', T['sliced'], sfx_ice_scrape(T['ship'] - T['sliced'] + 0.5, 5, 0.5), -11, 0.0, 5)
    add('hull_groan', T['later'], sfx_groan(T['gone'] - T['later'], 95, 6), -14, 0.0, 6)
    add('water_gurgle', T['later'], sfx_gurgle(T['gone'] - T['later'], 7), -16, 0.2, 6)
    add('sinking_boom', T['gone'], sfx_boom(1.8), -6, 0.0, 0, True)
    add('record_scratch', T['now'], sfx_scratch(0.52), -5, 0.0, 0, True)
    add('vhs_rewind', T['now'] + 0.1, sfx_vhs(T['what'] - T['now'] - 0.1), -14, 0.0, 6)
    add('tape_stop', T['what'], sfx_tape_stop(), -8, 0.0, 0, True)
    add('telegraph_lever', T['speed'], sfx_lever(), -9, -0.2, 0, True)
    add('telegraph_ding_1', T['speed'] + 0.04, sfx_ding(2200), -13, 0.2, 3, True)
    add('telegraph_ding_2', T['speed'] + 0.28, sfx_ding(2350), -13, 0.2, 3, True)
    add('telegraph_chain', T['speed'] + 0.04, sfx_chain(0.6), -17, -0.3, 6)
    scale = np.array([0, 2, 4, 5, 7, 9, 11])
    for i, tp in enumerate(np.linspace(T['ice2'], T['walls'], 16)):
        m = 72 + scale[i % 7] + 12 * (i // 7)
        add(f'pop_{i + 1:02d}', tp, sfx_pops(m, 17 + i), -16, -0.5 + i / 15, 4, True, var=f'midi {m}')
    add('swerve_screech', T['swerving'], sfx_screech(0.65), -13, 0.0, 5)
    for i, f0 in enumerate((720, 640, 560, 490, 430, 370)):
        add(f'bloop_{i + 1}', T['six'] + 0.28 * i, sfx_bloop(f0, 18 + i), -13, 0.4 - 0.15 * i, 3, True, var=f'{f0} Hz')
    add('under_groan', T['under'], sfx_groan(0.9, 80, 8), -13, 0.0, 6)
    add('crush_thud', T['crushes'], sfx_crunch(1.4, 22, 0.9), -4, 0.0, 0, True)
    add('crunch_small_1', T['first'], sfx_crunch(0.6, 23, 0.5), -9, -0.2, 0, True)
    add('crunch_small_2', T['two'], sfx_crunch(0.55, 24, 0.5), -9, 0.2, 0, True)
    add('bulkhead_clang_big', T['slam'], sfx_clang(210, 1.4, 1.0, 23), -4, 0.0, 0, True)
    add('bulkhead_clang_small', T['shut'], sfx_clang(260, 0.9, 0.6, 24), -9, 0.0, 0, True)
    add('lock_latch', T['lock'], sfx_lock(), -9, 0.0, 0, True)
    add('IMPACT_crash', T['crash'], sfx_impact(2.6), -2, 0.0, 0, True)
    for eid, tw, f in (('bonk_1', T['flies'], 880), ('bonk_2', T['across'], 620), ('bonk_3', T['deck'], 1000)):
        add(eid, tw, sfx_bonk(f, int(f)), -7, {880: -0.4, 620: 0.0, 1000: 0.4}[f], 0, True, var=f'{f} Hz')
    add('oof', T['deck'] + 0.22, sfx_oof(), -15, 0.0, 3, True)
    add('tin_fold_squeak', T['folds'], sfx_tin_fold(T['can'] - T['folds']), -14, 0.0, 5)
    add('tin_clink', T['can'] + 0.24, sfx_tin_clink(), -14, 0.2, 3, True)
    add('water_lapping', T['the'], sfx_lapping(4.6, 29), -20, 0.0, 6)
    for i, (dt, f) in enumerate(((0.5, 1500), (1.9, 1750), (3.1, 1380))):
        add(f'seagull_{i + 1}', T['the'] + dt, sfx_gull(f), -20, -0.4 + 0.4 * i, 6, var=f'{f} Hz')
    for i, m in enumerate((84, 88, 91, 96)):
        add(f'sunrise_chime_{i + 1}', T['the'] + 0.1 * i, sfx_chime(m, 1.6), -22, -0.3 + 0.2 * i, 4, True)
    add('crowd_cheer', T['survive'], sfx_cheer(1.4), -13, 0.0, 5)
    add('clapperboard', T['movie'], sfx_clack(), -6, 0.0, 0, True)
    add('red_stamp', T['movie'] + 0.16, sfx_stamp(), -8, 0.0, 0, True)
    add('sparkle_fade', T['safety'], sfx_sparkle(T['ship2'] - T['safety']), -18, 0.0, 6)
    add('water_bed', 0.0, sfx_waterbed(DURATION), -35, 0.0, 0)
    return E


# ---------------------------------------------------------------- measuring
def write_wav16(path, x):
    x = np.clip(np.atleast_2d(x), -1, 1)
    with wave.open(str(path), 'wb') as w:
        w.setnchannels(x.shape[0]); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((np.round(x.T * 32767)).astype('<i2').tobytes())


def loud(path):
    r = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', str(path), '-af', 'ebur128=peak=true', '-f', 'null', '-'], capture_output=True, text=True)
    s = r.stderr[r.stderr.rfind('Summary:'):]
    I = float(re.search(r'I:\s+(-?[\d.]+) LUFS', s).group(1))
    tp = float(re.search(r'Peak:\s+(-?[\d.]+) dBFS', s).group(1))
    lra = float(re.search(r'LRA:\s+([\d.]+) LU', s).group(1))
    return I, tp, lra


def rms(x):
    return float(np.sqrt(np.mean(np.square(x)))) if len(x) else 0.0


def limiter(x, ceil_db, blk=32, look=5):
    c = 10 ** (ceil_db / 20)
    n = x.shape[1] // blk * blk
    pk = np.abs(x[:, :n]).max(0).reshape(-1, blk).max(1)
    g = np.minimum(1, c / np.maximum(pk, 1e-9))
    gm = g.copy()
    for s in range(1, look + 1):
        gm[:-s] = np.minimum(gm[:-s], g[s:])
    w = np.hanning(2 * look + 1); w /= w.sum()
    gs = np.convolve(np.pad(gm, look, mode='edge'), w, 'valid')
    gs = np.minimum(gs, g)  # never above what the block needs...
    gs = np.convolve(np.pad(gs, look, mode='edge'), w, 'valid')
    gi = np.interp(np.arange(x.shape[1]), (np.arange(len(gs)) + 0.5) * blk, gs)
    y = x * gi
    return np.clip(y, -c, c)


# ---------------------------------------------------------------- main
def main():
    OUT.mkdir(parents=True, exist_ok=True)
    (ROOT / 'public/titanic/sfx').mkdir(parents=True, exist_ok=True)
    v_raw = load_voice()
    voice = process_voice(v_raw)
    env_v, _ = voice_env(voice)
    # speaking frames (10 ms) of the processed voice
    hop = 441
    nfr = N // hop
    vfr = db(np.sqrt((voice[:nfr * hop].reshape(nfr, hop) ** 2).mean(1)))
    spk = vfr > vfr.max() - 32
    spk = np.convolve(spk, np.ones(5), 'same') > 0
    spk_s = np.repeat(spk, hop)
    spk_s = np.concatenate([spk_s, np.zeros(N - len(spk_s), bool)])
    Vr = rms(voice[spk_s])
    print(f'voice speaking RMS {db(Vr):.1f} dBFS (pre-master)')

    # ---------------- BGM
    secs, acc = mk_bgm()
    secs, acc = mk_bgm5(secs, acc)
    names = list(secs)
    ref_names = ['1_sneaky_intro', '3_explainer_groove', '5_triumphant_outro']
    gains = {}
    for nm in names:
        buf, a, b = secs[nm]
        i0, i1 = int(a * SR), int(b * SR)
        m = spk_s[i0:i1]
        r_ = rms(buf[:, i0:i1][:, m]) if m.sum() > 2000 else 0
        gains[nm] = (Vr * 10 ** (-14 / 20) / r_) if r_ > 0 else None
    mean_g = np.exp(np.mean([np.log(gains[n]) for n in ref_names]))
    for nm in names:
        if nm not in ref_names or gains[nm] is None:
            gains[nm] = mean_g * 10 ** ({'2_sparse_tense': 4, '3b_build': 4, '4_cartoon_run': 1.5}.get(nm, 0) / 20)
    # sidechain: -14 dB while speaking, +4 dB in the gaps (smooth by the voice envelope)
    boost = 10 ** (4 * (1 - env_v) / 20)
    groove = np.zeros((2, N))
    for nm in names:
        groove += secs[nm][0] * gains[nm]
    groove *= boost[None]
    accg = acc * Vr
    bgm = groove + accg

    # ---------------- SFX
    E = build_sfx()
    for e in E:
        wf = e['wf']
        a = np.sqrt(np.mean(wf[np.abs(wf) > np.abs(wf).max() * 0.05] ** 2)) if len(wf) else 1
        e['wf'] = wf / max(a, 1e-9)
        e['i0'] = int(round(e['t'] * SR))
        e['gain'] = e['lvl']

    def seg_of(e):
        wf = e['wf']
        i0 = e['i0']
        n = max(0, min(len(wf), N - i0))
        dk = e['duck'] * env_v[i0:i0 + n]
        if e['imp'] and len(wf) > 0.6 * SR:       # long impact: let the punch through, sink the tail under speech
            tr = np.clip((np.arange(n) / SR - 0.25) / 0.2, 0, 1)
            dk = dk + 22 * tr * env_v[i0:i0 + n]
        return wf[:n] * Vr * 10 ** (e['gain'] / 20) * 10 ** (-dk / 20)

    def margin(e):
        s = seg_of(e)
        i0 = e['i0']
        n = len(s)
        win = int(0.25 * SR)
        worst = 99.0
        for a in range(0, n, win // 2):
            sl = slice(a, min(a + win, n))
            sp = spk_s[i0 + sl.start:i0 + sl.stop]
            if sp.mean() < 0.5:
                continue
            fx, vv = rms(s[sl][sp]), rms(voice[i0 + sl.start:i0 + sl.stop][sp])
            if fx < 1e-7:
                continue
            lim = 4.0 if (e['imp'] and a / SR < 0.4) else 8.0
            worst = min(worst, db(vv) - db(fx) - lim)
        return worst
    for _ in range(3):
        for e in E:
            if e['id'] == 'water_bed':
                continue
            w = margin(e)
            if w < 0:
                e['gain'] += w - 0.2
    sfx = np.zeros((2, N))
    for e in E:
        put(sfx, seg_of(e), e['t'], 0, e['pan'])
    voice_st = np.stack([voice, voice])

    # ---------------- master: sum, HPF 60 Hz, gain to -14 LUFS, soft look-ahead limiter, TP <= -1.5
    pre = voice_st + sfx + bgm
    nf = N + 8192
    Hs = np.fft.rfft(pre, nf, axis=1)
    f = np.maximum(np.fft.rfftfreq(nf, 1 / SR), 1e-3)
    hp = 1 / np.sqrt(1 + (60 / f) ** 4)
    pre = np.fft.irfft(Hs * hp[None], nf, axis=1)[:, :N]
    fa = np.clip(np.arange(N) / SR / 0.01, 0, 1)
    pre *= fa[None]
    gain_db = -14 - loud_tmp(pre)
    ceil = -1.5 - 0.7
    for it in range(10):
        g = 10 ** (gain_db / 20)
        mix = limiter(pre * g, ceil)
        write_wav16(OUT / 'mix.wav', mix)
        I, tp, lra = loud(OUT / 'mix.wav')
        if abs(I + 14) < 0.15 and tp <= -1.6:
            break
        if tp > -1.6:
            ceil -= (tp + 1.6) + 0.05
        if abs(I + 14) >= 0.15:
            gain_db += (-14 - I) * 1.1
    print(f'mix {I:.2f} LUFS, TP {tp:.2f} dBTP, LRA {lra:.1f} (gain {gain_db:+.1f} dB, limiter ceiling {ceil:.2f})')
    g = 10 ** (gain_db / 20)
    # stems with the same master gain (HPF applied to bgm/sfx too for consistency is skipped; stems are for review)
    write_wav16(OUT / 'voice_only.wav', voice_st * g)
    write_wav16(OUT / 'bgm.wav', bgm * g)
    write_wav16(OUT / 'sfx_only.wav', sfx * g)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(OUT / 'mix.wav'), '-lavfi', 'showspectrumpic=s=1600x700:legend=1:scale=log',
                    str(OUT / 'mix_spec.png')], check=True)

    # ---------------- report
    L = []
    mx = np.abs(mix).max()
    L.append(f'Almost History: Titanic Head-On  -  audio mix report  (generated by scripts/tit_audio.py)')
    L.append(f'duration {N / SR:.3f} s ({N} samples, 44.1 kHz stereo 16 bit)')
    L.append(f'integrated loudness {I:.2f} LUFS (target -14), true peak {tp:.2f} dBTP (limit -1.5), sample peak {db(mx):.2f} dBFS, LRA {lra:.1f} LU')
    L.append('NOBODY HAS LISTENED TO THIS. All checks are numbers and a spectrogram only.')
    L.append('')
    L.append('Voice vs BGM per section (RMS over speaking frames, final mix scale; target about -14 dB)')
    for nm in names:
        buf, a, b = secs[nm]
        i0, i1 = int(a * SR), int(b * SR)
        m = spk_s[i0:i1]
        bs = (buf * gains[nm] * boost[None])[:, i0:i1]
        vs = voice[i0:i1]
        if m.sum() > 2000:
            L.append(f'  {nm:22s} {a:6.2f}-{b:6.2f} s  voice {db(rms(vs[m] * g)):6.1f} dBFS  bgm {db(rms(bs[:, m] * g)):6.1f} dBFS  voice-bgm {db(rms(vs[m])) - db(rms(bs[:, m])):5.1f} dB  (speech {m.sum() / SR:.1f} s)')
        else:
            L.append(f'  {nm:22s} {a:6.2f}-{b:6.2f} s  (almost no speech here)')
    # also gaps
    L.append('  BGM level in speech gaps is +4 dB over the speaking level (sidechain release 220 ms, 15 ms attack).')
    L.append('')
    L.append('Accents (crash whistle/cymbal/thud, tock, final stinger) are placed at fixed levels relative to the voice, not in the section trims above.')
    L.append('')
    L.append('Speech vs SFX stem, 250 ms windows with >=50% speech (limit 8 dB; 4 dB allowed for the first 0.4 s of an impact):')
    sfx_stem = sfx[0]
    imp_zones = [(e['t'], e['t'] + 0.4) for e in E if e['imp']]
    bad = []
    win = int(0.25 * SR)
    allm = []
    for a in range(0, N - win, win // 2):
        sp = spk_s[a:a + win]
        if sp.mean() < 0.5:
            continue
        fx, vv = rms(sfx_stem[a:a + win][sp]), rms(voice[a:a + win][sp])
        if fx < 1e-7:
            continue
        mg = db(vv) - db(fx)
        t_a = a / SR
        lim = 4 if any(z0 - 0.25 <= t_a <= z1 for z0, z1 in imp_zones) else 8
        allm.append(mg)
        if mg < lim:
            bad.append((t_a, mg, lim))
    L.append(f'  {len(allm)} windows measured, min margin {min(allm):.1f} dB, median {np.median(allm):.1f} dB, {len(bad)} windows under their limit')
    for t_a, mg, lim in bad[:20]:
        L.append(f'    t={t_a:6.2f}s margin {mg:5.1f} dB (limit {lim})')
    L.append('')
    L.append('Per-event SFX (final gain re voice RMS, auto-lowered where it would cover words):')
    for e in E:
        L.append(f"  {e['t']:7.2f} s  {e['id']:24s} set {e['lvl']:6.1f} dB -> final {e['gain']:6.1f} dB  duck {e['duck']} dB{'  impact' if e['imp'] else ''}")
    open(OUT / 'mix_report.txt', 'w').write('\n'.join(L) + '\n')
    print('\n'.join(L[:14]))

    # ---------------- sound.json
    sj = dict(duration=round(DURATION, 3), sr=SR, bpm=BPM, beat=B, bar=4 * B, words_used={k: round(v, 3) for k, v in T.items()},
              sections=[dict(name=nm, start=round(secs[nm][1], 3), end=round(secs[nm][2], 3), bgm_gain_db=round(float(db(gains[nm])), 2)) for nm in names],
              accents=dict(crash_whistle_cymbal_thud=round(T['crash'], 3), tock=round(T['nothing'], 3), stinger=round(T['lastend'], 3)),
              master=dict(lufs=round(I, 2), true_peak_dbtp=round(tp, 2), gain_db=round(gain_db, 2), hpf_hz=60),
              sfx=[dict(id=e['id'], t=round(e['t'], 3), level_db_vs_voice=round(e['lvl'], 1), final_db=round(e['gain'], 1), pan=e['pan'], duck_db=e['duck'], variation=e['var']) for e in E])
    json.dump(sj, open(ROOT / 'src/films/titanic/sound.json', 'w'), indent=1)


def loud_tmp(x):
    """Integrated loudness (LUFS) of a float buffer, measured at a safe level and corrected back."""
    sc = 0.5 / max(np.abs(x).max(), 1e-9)
    p = OUT / '_tmp_pre.wav'
    write_wav16(p, x * sc)
    I, _, _ = loud(p)
    p.unlink()
    return I - 20 * np.log10(sc)


if __name__ == '__main__':
    main()
