#!/usr/bin/env python3
"""Synthesize original SFX (numpy) -> assets/sfx/<name>.wav + manifest.json. Deterministic (seeded)."""
import json
from pathlib import Path
import numpy as np, soundfile as sf
from scipy import signal

SR = 44100
ROOT = Path(__file__).resolve().parent.parent; OUT = ROOT / "assets/sfx"
rng = np.random.default_rng(1234)

def T(d): return np.arange(int(d*SR))/SR
def env_exp(t, k): return np.exp(-t*k)
def lp(x, f, o=4): return signal.sosfilt(signal.butter(o, f, 'low', fs=SR, output='sos'), x)
def hp(x, f, o=4): return signal.sosfilt(signal.butter(o, f, 'high', fs=SR, output='sos'), x)
def bp(x, f1, f2, o=3): return signal.sosfilt(signal.butter(o, [f1, f2], 'band', fs=SR, output='sos'), x)
def noise(n): return rng.standard_normal(n)
def norm(x, peak=0.85):
    x = x - np.mean(x); return x / (np.abs(x).max() + 1e-9) * peak
def fade(x, a=0.002, b=0.01):
    n = len(x); x = x.copy(); na, nb = int(a*SR), int(b*SR)
    x[:na] *= np.linspace(0, 1, na); x[-nb:] *= np.linspace(1, 0, nb); return x
def sat(x, g=2.0): return np.tanh(x*g)/np.tanh(g)

def clang(base=1180, d=1.4, bright=1.0):
    t = T(d)
    ratios = [1, 2.76, 5.40, 8.93, 13.34, 18.64]; amps = [1, .8, .6, .4, .25, .15]; decs = [3.2, 4.5, 6, 8, 11, 14]
    x = sum(a*np.sin(2*np.pi*base*r*t*(1+0.0008*i) + i)*env_exp(t, k) for i, (r, a, k) in enumerate(zip(ratios, amps, decs)))
    x += 0.8*hp(noise(len(t)), 3000)*env_exp(t, 60)*bright   # strike transient
    x += 0.5*bp(noise(len(t)), 800, 2500)*env_exp(t, 30)
    return fade(norm(x))

def whoosh(d=0.45, f0=500, f1=5000, up=True):
    n = int(d*SR); t = np.arange(n)/SR; x = noise(n)
    out = np.zeros(n); blocks = 24; bl = n//blocks
    for i in range(blocks):
        p = i/(blocks-1); f = f0*(f1/f0)**(p if up else 1-p)
        seg = bp(noise(bl+800), f*0.6, min(f*1.6, 20000), 2)[400:400+bl]; out[i*bl:(i+1)*bl] = seg
    e = np.sin(np.pi*np.clip(t/d, 0, 1))**1.6
    return fade(norm(out*e), 0.01, 0.03)

def pop(d=0.18, f=520):
    t = T(d); fr = f*np.exp(-t*30)+120
    ph = 2*np.pi*np.cumsum(fr)/SR
    x = np.sin(ph)*env_exp(t, 28) + 0.3*hp(noise(len(t)), 2500)*env_exp(t, 150)
    return fade(norm(x), 0.0005, 0.02)

def hit(d=0.4, f=95, crack=1.0, wet=1.0):
    t = T(d); fr = f*(1+2.5*np.exp(-t*40)); ph = 2*np.pi*np.cumsum(fr)/SR
    x = np.sin(ph)*env_exp(t, 14)*1.2
    x += crack*bp(noise(len(t)), 1200, 7000)*env_exp(t, 70)
    x += 0.5*lp(noise(len(t)), 600)*env_exp(t, 30)*wet
    return fade(norm(sat(x, 1.8)), 0.0005, 0.03)

def shutter(d=0.22):
    t = T(d); x = np.zeros_like(t)
    for t0, g in [(0.0, 1.0), (0.085, 0.8)]:
        m = t >= t0; tt = t[m]-t0
        x[m] += g*(bp(noise(m.sum()), 2000, 9000)*env_exp(tt, 90) + 0.6*np.sin(2*np.pi*1800*tt)*env_exp(tt, 140))
    return fade(norm(x), 0.0005, 0.02)

def riser(d=3.5):
    t = T(d); p = t/d
    f = 120*(2**(p*4.2)); ph = 2*np.pi*np.cumsum(f)/SR
    tone = np.sin(ph) + 0.5*signal.sawtooth(ph*1.003)
    nz = noise(len(t)); sweep = np.zeros_like(t); blocks = 70; bl = len(t)//blocks
    for i in range(blocks):
        fc = 300*(40**(i/blocks)); seg = bp(noise(bl+800), fc*0.7, min(fc*1.4, 18000), 2)[400:400+bl]; sweep[i*bl:(i+1)*bl] = seg
    x = (0.5*tone*(p**1.5) + 1.2*sweep*(0.2+p**2))
    x *= (0.15 + 0.85*p**1.3) * (1+0.25*np.sin(2*np.pi*(4+10*p)*t)*p)
    return fade(norm(sat(x, 1.4)), 0.02, 0.02)

def flash(d=1.2):
    t = T(d)
    x = sum(a*np.sin(2*np.pi*f*t)*env_exp(t, k) for f, a, k in [(880, 1, 3), (1320, .7, 4), (1760, .6, 5), (2640, .35, 7), (3520, .25, 9)])
    x += 0.9*hp(noise(len(t)), 4000)*env_exp(t, 18)
    x += 1.0*np.sin(2*np.pi*55*t)*env_exp(t, 5)
    return fade(norm(x), 0.001, 0.05)

def boom(d=2.0):
    t = T(d); fr = 70*np.exp(-t*3.5)+32; ph = 2*np.pi*np.cumsum(fr)/SR
    x = np.sin(ph)*env_exp(t, 2.2)*1.3 + 0.8*lp(noise(len(t)), 300)*env_exp(t, 6) + 0.5*hp(noise(len(t)), 2000)*env_exp(t, 40)
    return fade(norm(sat(x, 2.0)), 0.001, 0.15)

def crack(d=0.9):
    x = np.zeros(int(d*SR))
    t = T(d)
    for t0 in [0, 0.03, 0.07, 0.12, 0.2, 0.31]:
        i = int(t0*SR); n = int(rng.uniform(0.02, 0.06)*SR)
        g = rng.uniform(0.5, 1); seg = hp(noise(n+200), rng.uniform(2500, 5000))[100:100+n]*np.exp(-np.arange(n)/SR*rng.uniform(80, 200))
        x[i:i+n] += g*seg
    for i in range(14):
        t0 = rng.uniform(0.1, 0.7); f = rng.uniform(3000, 8000); m = t >= t0; tt = t[m]-t0
        x[m] += 0.15*np.sin(2*np.pi*f*tt)*env_exp(tt, 60)   # tinkles
    x += 0.5*lp(noise(len(t)), 500)*env_exp(t, 25)
    return fade(norm(x), 0.0005, 0.08)

def boing(d=0.5):
    t = T(d); fr = 300 + 250*np.sin(2*np.pi*7*t)*np.exp(-t*5) + 200*np.exp(-t*8)
    ph = 2*np.pi*np.cumsum(fr)/SR
    x = (np.sin(ph) + 0.4*np.sin(2*ph))*env_exp(t, 5)
    return fade(norm(x), 0.002, 0.05)

def wah(d=1.1):
    t = T(d)
    notes = [(0, 0.28, 311), (0.28, 0.28, 293), (0.56, 0.54, 277)]
    x = np.zeros_like(t)
    for s, l, f in notes:
        m = (t >= s) & (t < s+l); tt = t[m]-s
        f_ = f*(1+0.012*np.sin(2*np.pi*6*tt)) * (np.where(tt > l*0.5, 1-0.08*(tt-l*0.5)/(l*0.5), 1) if s > 0.5 else 1)
        ph = 2*np.pi*np.cumsum(f_)/SR; x[m] = signal.sawtooth(ph)*np.minimum(1, tt/0.02)*np.minimum(1, (l-tt)/0.04)
        # wah filter sweep
        seg = x[m]; out = np.zeros_like(seg); bl = 512
        for j in range(0, len(seg), bl):
            fc = 500 + 900*np.sin(np.pi*min(1, (j/SR)/l)); out[j:j+bl] = lp(np.pad(seg, (0, bl))[j:j+bl], fc, 2) if False else seg[j:j+bl]
        x[m] = out
    x = lp(x, 1800, 2); return fade(norm(x), 0.004, 0.08)

def ding(d=1.2):
    t = T(d)
    x = sum(a*np.sin(2*np.pi*f*t)*env_exp(t, k) for f, a, k in [(1568, 1, 3.5), (3136*1.0, .35, 5), (4186, .25, 7), (2093, .4, 4)])
    return fade(norm(x), 0.001, 0.06)

def main():
    OUT.mkdir(parents=True, exist_ok=True)
    S = {}
    for i, (b, br) in enumerate([(1180, 1), (1320, 1.2), (990, 0.9), (1500, 1.1)]): S[f"clang{i+1}"] = clang(b, 1.3, br)
    for i, (d, a, b, up) in enumerate([(0.4, 600, 6000, True), (0.55, 300, 4000, True), (0.3, 5000, 800, False), (0.7, 400, 7000, True)]): S[f"whoosh{i+1}"] = whoosh(d, a, b, up)
    S["pop"] = pop(); S["pop2"] = pop(0.15, 700)
    for i, (f, c) in enumerate([(95, 1.0), (75, 1.4), (120, 0.7)]): S[f"hit{i+1}"] = hit(0.4, f, c)
    S["slap"] = hit(0.25, 160, 1.8, 0.2)
    S["shutter"] = shutter(); S["riser"] = riser(3.5); S["powerup_flash"] = flash(); S["boom"] = boom()
    S["crack"] = crack(); S["boing"] = boing(); S["wah"] = wah(); S["ding"] = ding()
    man = {}
    for k, v in S.items():
        sf.write(OUT/f"{k}.wav", v.astype(np.float32), SR, subtype="PCM_16")
        man[k] = {"file": f"assets/sfx/{k}.wav", "dur": round(len(v)/SR, 3), "peak": round(float(np.abs(v).max()), 3)}
        print(k, man[k]["dur"])
    json.dump(man, open(OUT/"manifest.json", "w"), indent=1)
if __name__ == "__main__": main()
