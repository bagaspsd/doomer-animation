"""Step 1 of the story pipeline: ingest the client's voice recording.

python scripts/pipeline/ingest_voice.py <in.(mp3|wav|m4a..)> <out.wav> [--trim-over 0.12] [--keep-gap 0.10] [--threshold-db -44]
                                         [--tempo 1.10] [--peak 0.9] [--no-trim] [--report report.json]

* decodes to mono 44.1 kHz float
* silence trim: every silence longer than --trim-over seconds (level under --threshold-db on 5 ms RMS) is squeezed to
  --keep-gap seconds; leading silence is cut (20 ms kept) and the tail keeps 0.15 s; 4 ms fades at every join
* optional tempo (ffmpeg atempo, time-domain: no phase-vocoder smear), then peak normalise to --peak
* it is ALWAYS the client's own recording: no voice is generated, no other audio is mixed in.
This is the exact recipe that produced public/titanic/voice.wav (tit.mp3: -44 dB, 0.12/0.10, atempo 1.10).
"""
import json, subprocess, sys, tempfile, wave, os
import numpy as np

SR = 44100


def arg(name, d, cast=float):
    return cast(sys.argv[sys.argv.index(name) + 1]) if name in sys.argv else d


def decode(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32).copy()


def trim_silence(x, over, keep, thr_db):
    hop = int(0.005 * SR)
    n = len(x) // hop
    rms = np.sqrt((x[:n * hop].reshape(n, hop) ** 2).mean(1)) + 1e-9
    sil = 20 * np.log10(rms) < thr_db
    runs, i = [], 0
    while i < n:
        if sil[i]:
            j = i
            while j < n and sil[j]:
                j += 1
            runs.append((i, j))
            i = j
        else:
            i += 1
    pieces, pos, saved = [], 0, 0.0
    for a, b in runs:
        d = (b - a) * hop / SR
        if a == 0:  # leading silence
            pos = max(0, b * hop - int(0.02 * SR))
            saved += max(0.0, d - 0.02)
            continue
        if b == n:  # trailing silence: keep a short tail
            pieces.append(x[pos:a * hop + int(0.15 * SR)])
            saved += max(0.0, d - 0.15)
            pos = len(x)
            continue
        if d > over:
            k = int(keep * SR)
            pieces.append(x[pos:a * hop + k // 2])
            pos = b * hop - k // 2
            saved += d - keep
    if pos < len(x):
        pieces.append(x[pos:])
    f = int(0.004 * SR)
    out = []
    for k, p in enumerate(pieces):
        p = p.copy()
        if k > 0 and len(p) > f:
            p[:f] *= np.linspace(0, 1, f)
        if k < len(pieces) - 1 and len(p) > f:
            p[-f:] *= np.linspace(1, 0, f)
        out.append(p)
    return np.concatenate(out), len(runs), saved


def write_wav(path, y):
    with wave.open(path, 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((np.clip(y, -1, 1) * 32767).astype(np.int16).tobytes())


def main():
    src, dst = sys.argv[1], sys.argv[2]
    over, keep, thr = arg('--trim-over', 0.12), arg('--keep-gap', 0.10), arg('--threshold-db', -44.0)
    tempo, peak = arg('--tempo', 1.0), arg('--peak', 0.9)
    x = decode(src)
    d0 = len(x) / SR
    gaps, saved = 0, 0.0
    if '--no-trim' not in sys.argv:
        x, gaps, saved = trim_silence(x, over, keep, thr)
    d1 = len(x) / SR
    x = x / max(1e-6, float(np.abs(x).max())) * peak
    os.makedirs(os.path.dirname(os.path.abspath(dst)), exist_ok=True)
    if abs(tempo - 1.0) > 1e-3:
        with tempfile.TemporaryDirectory() as td:
            mid = os.path.join(td, 'trim.wav')
            write_wav(mid, x)
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', mid, '-af', f'atempo={tempo:.5f}', '-ar', str(SR), '-ac', '1', dst], check=True)
    else:
        write_wav(dst, x)
    out_d = float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', dst], capture_output=True, text=True).stdout.strip())
    rep = dict(source=os.path.basename(src), input_s=round(d0, 3), after_trim_s=round(d1, 3), silences_squeezed=gaps, removed_s=round(saved, 3), tempo=tempo, output_s=round(out_d, 3), threshold_db=thr, trim_over=over, keep_gap=keep, peak=peak)
    if '--report' in sys.argv:
        json.dump(rep, open(sys.argv[sys.argv.index('--report') + 1], 'w'), indent=2)
    print(json.dumps(rep))


if __name__ == '__main__':
    main()
