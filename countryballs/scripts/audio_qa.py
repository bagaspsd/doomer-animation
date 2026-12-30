#!/usr/bin/env python3
"""QA: voice/SFX/mix stats -> audio/qa_report.txt, spectrogram PNGs -> audio/proof/"""
import json, sys
from pathlib import Path
import numpy as np, soundfile as sf
import matplotlib; matplotlib.use("Agg"); import matplotlib.pyplot as plt
from scipy import signal
ROOT = Path(__file__).resolve().parent.parent; A = ROOT/"audio"; (A/"proof").mkdir(parents=True, exist_ok=True)
L = []; bad = 0
def db(x): return 20*np.log10(max(x, 1e-9))
def f0(a, sr):
    seg = a[len(a)//4:len(a)//4+int(0.06*sr)*2]
    if len(seg) < 1000: return 0
    ac = signal.correlate(seg, seg, 'full')[len(seg)-1:]; lo, hi = int(sr/400), int(sr/60)
    return sr/(lo+np.argmax(ac[lo:hi]))
def centroid(a, sr):
    f, p = signal.welch(a, sr, nperseg=2048); return float((f*p).sum()/(p.sum()+1e-12)), f, p
man = json.load(open(ROOT/"assets/voice/manifest.json")); dl = {l["id"]: l for l in json.load(open(ROOT/"config/dialogue.json"))["lines"]}
L.append("== VOICES (peak<=-1dBFS, no clip, fits max_dur, 44.1k mono, spectrum) ==")
byspk = {}
for v in man:
    a, sr = sf.read(ROOT/v["file"]); info = sf.info(ROOT/v["file"])
    pk = db(np.abs(a).max()); c, f, p = centroid(a, sr); hf = p[f > 8000].sum()/p.sum(); clip = int((np.abs(a) >= 0.999).sum())
    ok = pk <= -1 and clip == 0 and len(a)/sr <= dl[v["id"]]["max_dur"] and sr == 44100 and info.channels == 1 and hf < 0.05 and c > 300
    bad += not ok; byspk.setdefault(v["spk"], []).append((v["id"], a, f0(a, sr)))
    L.append(f"{v['id']:3} {v['spk']:4} {v['voice']:34} dur={len(a)/sr:.2f}/{dl[v['id']]['max_dur']} peak={pk:6.1f}dB rms={db(np.sqrt(np.mean(a**2))):6.1f} f0~{f0(a,sr):5.0f}Hz centroid={c:5.0f}Hz HF>8k={hf*100:.1f}% clip={clip} {'OK' if ok else 'FAIL'}")
L.append("\n== SPEAKER MEDIAN F0 (distinctness) ==")
for s, xs in byspk.items(): L.append(f"{s:4} median f0 ~ {np.median([x[2] for x in xs]):.0f} Hz")
L.append("\n== SFX ==")
for k, m in json.load(open(ROOT/"assets/sfx/manifest.json")).items():
    a, sr = sf.read(ROOT/m["file"]); pk = db(np.abs(a).max()); c, f, p = centroid(a, sr)
    ok = pk <= -1 and sr == 44100 and len(a) > 100 and abs(a.mean()) < 0.01; bad += not ok
    L.append(f"{k:14} dur={len(a)/sr:.2f}s peak={pk:6.1f}dB centroid={c:6.0f}Hz {'OK' if ok else 'FAIL'}")
mx = ROOT/"out/mix.wav"
if mx.exists():
    a, sr = sf.read(mx); pk = db(np.abs(a).max()); clip = int((np.abs(a) >= 0.999).sum())
    ok = pk <= -1 and clip == 0 and abs(len(a)/sr-62) < 1e-3; bad += not ok
    L.append(f"\n== MIX out/mix.wav == dur={len(a)/sr:.3f}s peak={pk:.2f}dBFS clipped={clip} last-0.05s rms={db(np.sqrt(np.mean(a[-2205:]**2))):.1f}dB {'OK' if ok else 'FAIL'}")
else: L.append("\n== MIX: out/mix.wav not present ==")
L.append(f"\nRESULT: {'PASS' if bad == 0 else f'{bad} FAIL'}")
open(A/"qa_report.txt", "w").write("\n".join(L)); print("\n".join(L))
# one spectrogram per speaker
fig, ax = plt.subplots(2, 4, figsize=(16, 6))
for axx, (s, xs) in zip(ax.flat, byspk.items()):
    i, a, _ = max(xs, key=lambda x: len(x[1])); axx.specgram(a, NFFT=1024, Fs=44100, noverlap=768, cmap="magma", vmin=-120); axx.set_ylim(0, 10000); axx.set_title(f"{s} ({i})")
plt.tight_layout(); plt.savefig(A/"proof/voices_spectrograms.png", dpi=80)
