#!/usr/bin/env python3
"""Deterministic final mix: music (user's, never synthesized) ducked under voice + SFX at event times.
usage: audio_mix.py [--events assets/audio/events.json] [--voices assets/voice/manifest.json] [--music assets/audio/music.mp3]
                    [--out out/mix.wav] [--len 62.0]
events.json: [{"t": sec, "sfx": "clang1", "gain": 1.0}, ...]   (sfx = name in assets/sfx/manifest.json)"""
import argparse, json, subprocess, sys, os
from pathlib import Path
import numpy as np, soundfile as sf
from scipy import signal

SR = 44100
ROOT = Path(__file__).resolve().parent.parent

def load_mono(p):
    a, sr = sf.read(p, always_2d=True); a = a.mean(1)
    assert sr == SR, (p, sr); return a

def decode_music(path, n):
    r = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-t", str(n/SR+1), "-f", "f32le", "-ac", "2", "-ar", str(SR), "-"], capture_output=True, check=True)
    a = np.frombuffer(r.stdout, np.float32).reshape(-1, 2).astype(np.float64)
    out = np.zeros((n, 2)); m = min(n, len(a)); out[:m] = a[:m]; return out

def place(buf, x, t, gain=1.0):
    i = int(round(t*SR))
    if i >= len(buf) or i + len(x) <= 0: return
    s = max(0, -i); e = min(len(x), len(buf)-i); buf[i+s:i+e] += x[s:e]*gain

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--events", default=str(ROOT/"assets/audio/events.json"))
    ap.add_argument("--voices", default=str(ROOT/"assets/voice/manifest.json"))
    ap.add_argument("--music", default=str(ROOT/"assets/audio/music.mp3"))
    ap.add_argument("--out", default=str(ROOT/"out/mix.wav"))
    ap.add_argument("--len", type=float, default=None, help="default: duration from config/beats.json (62.0)")
    ap.add_argument("--duck_db", type=float, default=-4.0)
    ap.add_argument("--music_rms_db", type=float, default=-18.0)
    ap.add_argument("--voice_gain", type=float, default=1.0)
    ap.add_argument("--sfx_gain", type=float, default=0.8)
    ap.add_argument("--peak_db", type=float, default=-1.5)
    a = ap.parse_args()
    if a.len is None: a.len = float(json.load(open(ROOT/'config/beats.json')).get('duration', 62.0))
    N = int(round(a.len*SR)); Path(a.out).parent.mkdir(parents=True, exist_ok=True)

    # voices
    voice = np.zeros(N); vmask = np.zeros(N)
    for v in json.load(open(a.voices)):
        x = load_mono(ROOT/v["file"]) if not os.path.isabs(v["file"]) else load_mono(v["file"])
        place(voice, x, v["t"], a.voice_gain)
        i = int(round(v["t"]*SR)); vmask[max(0, i):min(N, i+len(x))] = 1
    # sfx
    sfxman = json.load(open(ROOT/"assets/sfx/manifest.json")); sfx = np.zeros(N); nev = 0
    if os.path.exists(a.events):
        for e in sorted(json.load(open(a.events)), key=lambda e: (e["t"], e["sfx"])):
            if e["sfx"] not in sfxman: print(f"WARN unknown sfx {e['sfx']}", file=sys.stderr); continue
            place(sfx, load_mono(ROOT/sfxman[e["sfx"]]["file"]), e["t"], e.get("gain", 1.0)*a.sfx_gain); nev += 1
    else: print(f"WARN events file missing: {a.events}", file=sys.stderr)

    # music (never synthesized)
    music = np.zeros((N, 2))
    if os.path.exists(a.music):
        music = decode_music(a.music, N)
        rms = np.sqrt(np.mean(music**2)); music *= 10**(a.music_rms_db/20)/(rms+1e-9)
        # duck: smoothed mask, 25 ms attack / 300 ms release
        g = SR/44; m = vmask[::44]
        sm = np.zeros(len(m)); c = 0.0; ka = 1-np.exp(-1/(0.025*g)); kr = 1-np.exp(-1/(0.3*g))
        for i, x in enumerate(m): c += (x-c)*(ka if x > c else kr); sm[i] = c
        sm = np.interp(np.arange(N)/SR, np.arange(len(sm))/g, sm)
        gain = 10**(a.duck_db*sm/20); music *= gain[:, None]
    else:
        print("\n!!!!!! WARNING: assets/audio/music.mp3 MISSING -> mixing WITHOUT music (music is never generated) !!!!!!\n", file=sys.stderr)

    L = music[:, 0] + voice + sfx; R = music[:, 1] + voice + sfx
    st = np.stack([L, R], 1)
    # 0.5 s fade-out ending exactly at end
    fo = int(0.5*SR); st[-fo:] *= (np.linspace(1, 0, fo)**1.5)[:, None]
    # soft limiter then peak-normalise to target
    pk = np.abs(st).max()
    st *= 10**(a.peak_db/20)/(np.abs(st).max()+1e-9)
    sf.write(a.out, st.astype(np.float32), SR, subtype="PCM_16")
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", a.out, "-c:a", "aac", "-b:a", "256k", str(Path(a.out).with_suffix(".m4a"))], check=True)
    print(f"mix: {a.out} dur={len(st)/SR:.3f}s events={nev} music={'yes' if os.path.exists(a.music) else 'NO'} peak={20*np.log10(np.abs(st).max()):.2f} dBFS")
if __name__ == "__main__": main()
