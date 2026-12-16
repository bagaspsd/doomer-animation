"""STUB mixer (template/INTERFACES.md): used only while scripts/kit_audio/mix.py (agent "audio") is not in the tree.
Same CLI as the real one:
  audio_stub.py --voice voice.wav --words words.json --cuts cuts.json --events events.json --out mix.wav
                [--style quirky] [--bpm 120] [--duration S] [--lufs -14] [--tp -1.5]
cuts.json = [seconds, ...]; events.json = [{t, kind: 'impact'|'pop'|'riser'|'stinger', gain_db?}]. numpy only, all synthesised,
the ONLY voice is --voice. Bed = plucked pentatonic arpeggio ducked 12 dB under speech; a whoosh on every cut; loudnorm at the end.
"""
import json, subprocess, sys, tempfile, os
import numpy as np

SR = 44100


def arg(n, d=None, c=str):
    return c(sys.argv[sys.argv.index(n) + 1]) if n in sys.argv else d


def load(p):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', p, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).astype(np.float64)


def add(buf, x, t, g=1.0):
    i = int(t * SR)
    if i < 0 or i >= len(buf):
        return
    n = min(len(x), len(buf) - i)
    buf[i:i + n] += x[:n] * g


def whoosh(rng, d=0.45):
    n = int(d * SR)
    x = rng.standard_normal(n)
    k = np.linspace(0, 1, n)
    # sweep: moving one-pole low-pass opens then closes
    y = np.zeros(n)
    s = 0.0
    for i in range(n):
        a = 0.02 + 0.5 * np.sin(np.pi * k[i]) ** 2
        s += a * (x[i] - s)
        y[i] = s
    return y * np.sin(np.pi * k) ** 1.5 * 1.6


def pluck(f, d=0.5):
    n = int(d * SR)
    t = np.arange(n) / SR
    return (np.sin(2 * np.pi * f * t) + 0.3 * np.sin(4 * np.pi * f * t)) * np.exp(-t * 7) * (1 - np.exp(-t * 400))


def hit(rng, d=0.5):
    n = int(d * SR)
    t = np.arange(n) / SR
    return (np.sin(2 * np.pi * (55 + 90 * np.exp(-t * 18)) * t) * np.exp(-t * 7) + 0.25 * rng.standard_normal(n) * np.exp(-t * 30))


def main():
    voice = load(arg('--voice'))
    words = json.load(open(arg('--words')))
    cuts = json.load(open(arg('--cuts'))) if arg('--cuts') else []
    events = json.load(open(arg('--events'))) if arg('--events') else []
    bpm = arg('--bpm', 120, float)
    dur = arg('--duration', None, float) or len(voice) / SR + 0.3
    n = int(dur * SR)
    rng = np.random.default_rng(7)
    v = np.zeros(n)
    add(v, voice, 0)
    # speech mask (smoothed) for ducking
    env = np.zeros(n)
    for w in words:
        env[int(w['s'] * SR):int(w['e'] * SR)] = 1
    k = int(0.12 * SR)
    env = np.convolve(env, np.ones(k) / k, 'same')
    duck = 1 - 0.75 * np.clip(env * 1.4, 0, 1)
    bed = np.zeros(n)
    beat = 60 / bpm
    scale = [220.0 * 2 ** (s / 12) for s in (0, 3, 5, 7, 10, 12, 15)]
    t = 0.0
    i = 0
    while t < dur:
        add(bed, pluck(scale[[0, 2, 4, 3, 5, 2, 4, 1][i % 8]], 0.4), t, 0.25 if i % 2 else 0.18)
        if i % 4 == 0:
            add(bed, pluck(scale[0] / 2, 0.8), t, 0.3)
        t += beat / 2
        i += 1
    bed *= duck
    sfx = np.zeros(n)
    for c in cuts:
        add(sfx, whoosh(rng), max(0, c - 0.25), 0.22)
    for e in events:
        g = 10 ** (e.get('gain_db', -6) / 20)
        if e.get('kind') in ('impact', 'stinger'):
            add(sfx, hit(rng), e['t'], g)
        elif e.get('kind') == 'pop':
            add(sfx, pluck(880, 0.12), e['t'], g)
        elif e.get('kind') == 'riser':
            add(sfx, whoosh(rng, 1.2), e['t'], g)
    voice_only = v
    mix = voice_only * 0.9 + bed * 0.22 + sfx * 0.5
    st = np.stack([mix, mix])
    with tempfile.TemporaryDirectory() as td:
        raw = os.path.join(td, 'raw.wav')
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', raw], input=np.ascontiguousarray(st.T.astype('<f4')).tobytes(), check=True)
        lufs, tp = arg('--lufs', -14, float), arg('--tp', -1.5, float)
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', raw, '-af', f'loudnorm=I={lufs}:TP={tp - 0.5}:LRA=7:linear=false', '-ar', str(SR), '-ac', '2', arg('--out')], check=True)
    print(json.dumps(dict(out=arg('--out'), duration=round(dur, 2), cuts=len(cuts), events=len(events), engine='STUB audio_stub.py')))


if __name__ == '__main__':
    main()
