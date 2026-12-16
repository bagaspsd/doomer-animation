"""kit_audio.sfx_fx2 - material / nature / vehicle / crowd effects (ship horn, water, ice, metal, glass, fire, steam, crowd...)."""
from __future__ import annotations

import numpy as np

from . import dsp, instruments as I
from .dsp import SR, expdecay, ffilt, noise, resonator, rng, tt
from .sfx_core import env_ar, finish, modal, place, sfx, stereo_pan_sweep, sweep_bp, tone_sweep


# =============================================================== ship / vehicles / alarms
@sfx('vehicle', 'Ship horn: two detuned low brass-like blasts with air and room (1.5 s)', rel_db=-8, aliases=('ship_horn', 'horn'))
def ship_horn(seed=70, d=1.8, f0=70.0):
    n = int(d * SR)
    t = np.arange(n) / SR
    x = np.zeros(n)
    for f, a in ((f0, 1.0), (f0 * 1.498, 0.7), (f0 * 2.0 * 1.003, 0.4)):
        ph = np.cumsum(2 * np.pi * f * (1 + 0.004 * np.exp(-t / 0.1) * -1) / SR)
        for h in range(1, 28):
            x += a * np.sin(h * ph) / h ** 1.1 / np.sqrt(1 + (h * f / 1100) ** 4)
    x += 0.15 * ffilt(noise(d, seed)[:n], 200, 2500) * np.clip(1 - t / 0.2, 0, 1)
    e = np.clip(t / 0.09, 0, 1) ** 1.5 * np.clip((d - t) / 0.25, 0, 1) ** 1.5
    x = np.tanh(1.8 * x * e / np.max(np.abs(x)))
    return finish(np.stack([x, np.roll(x, 40)]), hp=30, peak_db=-1.0, rev=dict(rt60=1.8, wet=0.3), fade_out=0.3)


@sfx('vehicle', 'Train/steamboat whistle (high, breathy, with pitch bend at start)', rel_db=-10, aliases=('whistle_steam',))
def steam_whistle(seed=71, d=1.4, f=620.0):
    n = int(d * SR)
    t = np.arange(n) / SR
    fe = f * (1 + 0.04 * np.exp(-t / 0.06)) * (1 + 0.006 * np.sin(2 * np.pi * 5.5 * t))
    ph = np.cumsum(2 * np.pi * fe / SR)
    x = np.sin(ph) + 0.5 * np.sin(2 * ph) + 0.25 * np.sin(3 * ph) + 0.12 * np.sin(5 * ph)
    x += 0.3 * ffilt(noise(d, seed)[:n], 2000, 9000)
    x *= np.clip(t / 0.05, 0, 1) * np.clip((d - t) / 0.2, 0, 1)
    return finish(x, hp=200, peak_db=-1.5, rev=dict(rt60=1.2, wet=0.25), fade_out=0.2)


@sfx('vehicle', 'Alarm klaxon / siren whoop (two-tone sweep, comic panic)', rel_db=-11, aliases=('alarm',))
def klaxon(seed=72, d=1.6):
    n = int(d * SR)
    t = np.arange(n) / SR
    f = 520 + 380 * (0.5 + 0.5 * np.sin(2 * np.pi * 1.6 * t - 1.57))
    ph = np.cumsum(2 * np.pi * f / SR)
    x = np.sign(np.sin(ph)) * 0.6 + np.sin(2 * ph) * 0.3
    x = ffilt(x, 200, 4500) * np.clip(t / 0.02, 0, 1) * np.clip((d - t) / 0.08, 0, 1)
    return finish(x, hp=150, peak_db=-2, sat=0.2, rev=dict(rt60=0.5, wet=0.15))


@sfx('vehicle', 'Ship bell: 4 clanks (ding-ding, ding-ding)', rel_db=-9, aliases=('ship_bell',))
def ship_bell(seed=73, strikes=4):
    out = np.zeros(int((0.55 * strikes + 2.0) * SR))
    for k in range(strikes):
        t0 = k * 0.5 + (0.12 if k >= strikes // 2 else 0)
        x = I.bell(79, 1.8, 1.2, seed + k)
        i = int(t0 * SR)
        out[i:i + len(x)] += x[:max(0, len(out) - i)] * (0.9 + 0.1 * (k % 2))
    return finish(out, hp=150, peak_db=-1.5, rev=dict(rt60=1.2, wet=0.22), fade_out=0.3)


@sfx('vehicle', 'Engine rumble / diesel idle, loopable (2 s)', rel_db=-18, aliases=('engine',))
def engine_rumble(seed=74, d=2.0, rpm=900.0):
    n = int(d * SR)
    t = np.arange(n) / SR
    f = rpm / 60 * 3
    x = sum(np.sin(2 * np.pi * f * h * t + h) * 1 / h for h in range(1, 14)) * (1 + 0.4 * np.sin(2 * np.pi * f / 3 * t))
    x += 0.8 * ffilt(noise(d, seed)[:n], 30, 220)
    x = np.tanh(x * 0.5)
    return finish(x, hp=25, lp=900, peak_db=-3, fade_in=0.02, fade_out=0.02)


@sfx('vehicle', 'Wheel/steering creak + spin (ratchet)', rel_db=-14)
def wheel_spin(seed=75, d=1.2):
    n = int(d * SR)
    t = np.arange(n) / SR
    r = rng(seed)
    x = np.zeros(n)
    k = 0.0
    while k < d:
        i = int(k * SR)
        c = modal(0.04, [(1500 + 200 * r.random(), 1, 0.005), (3200, 0.4, 0.004)]) + ffilt(r.standard_normal(int(0.04 * SR)), 800, 6000) * expdecay(0.04, 0.004)
        x[i:i + len(c)] += c[:n - i] * (0.6 + 0.4 * r.random())
        k += 0.055 * (1 + 0.8 * (k / d))
    x += 0.15 * ffilt(noise(d, seed + 2)[:n], 100, 700) * env_ar(d, 0.1, 0.5)
    return finish(x, hp=100, peak_db=-2, rev=dict(rt60=0.4, wet=0.12))


# =============================================================== water
@sfx('water', 'Splash: big noise burst + resonant bubbles + falling droplets', rel_db=-9, aliases=('splash',))
def water_splash(seed=80, d=1.4, size=1.0):
    n = int(d * SR)
    t = np.arange(n) / SR
    x = ffilt(noise(d, seed)[:n], 300 / size, 7000) * np.exp(-t / (0.12 * size)) * 1.0
    x += 0.5 * ffilt(noise(d, seed + 1)[:n], 100, 900) * np.exp(-t / (0.35 * size))
    r = rng(seed)
    for k in range(int(22 * size)):
        t0 = 0.02 + r.random() ** 1.7 * 0.9
        f = 500 + 2500 * r.random()
        i = int(t0 * SR)
        L = int(0.07 * SR)
        tt_ = np.arange(L) / SR
        b = np.sin(np.cumsum(2 * np.pi * f * (1 + 1.5 * tt_ / 0.07) / SR)) * np.exp(-tt_ / 0.02) * (0.15 + 0.35 * r.random())
        x[i:i + L] += b[:max(0, n - i)]
    return finish(np.stack([x, np.roll(x, 25)]), hp=60, peak_db=-1.5, rev=dict(rt60=0.6, wet=0.2), fade_out=0.15)


@sfx('water', 'Water drip (single bubble plink)', rel_db=-15, aliases=('drip',))
def water_drip(seed=81, f=1200.0):
    d = 0.3
    t = tt(d)
    x = np.sin(np.cumsum(2 * np.pi * f * (1 + 1.2 * t / 0.05) / SR)) * np.exp(-t / 0.035) * (1 - np.exp(-t / 0.001))
    return finish(x, hp=300, peak_db=-2, rev=dict(rt60=0.9, wet=0.3), fade_out=0.1)


@sfx('water', 'Bubbles rising (cluster of pops)', rel_db=-14, aliases=('bubbles',))
def bubbles(seed=82, d=1.5, density=22):
    n = int(d * SR)
    out = np.zeros(n)
    r = rng(seed)
    for k in range(int(density * d)):
        t0 = r.random() * (d - 0.15)
        f = 400 + 1800 * r.random() ** 2
        L = int(0.09 * SR)
        tt_ = np.arange(L) / SR
        b = np.sin(np.cumsum(2 * np.pi * f * (1 + 1.5 * tt_ / 0.05) / SR)) * np.exp(-tt_ / 0.025) * (0.2 + 0.8 * r.random())
        i = int(t0 * SR)
        out[i:i + L] += b
    return finish(np.stack([out, np.roll(out, 60)]), hp=200, peak_db=-2, rev=dict(rt60=0.6, wet=0.2), fade_out=0.1)


@sfx('water', 'Wave wash / lapping ocean, loopable-ish (swell envelope)', rel_db=-18, aliases=('waves',))
def waves(seed=83, d=5.0, period=5.0):
    n = int(d * SR)
    t = np.arange(n) / SR
    x = ffilt(noise(d, seed)[:n], 150, 3500, 2)
    sw = 0.45 + 0.55 * np.sin(2 * np.pi * t / period - 1.2) ** 2
    hiss = ffilt(noise(d, seed + 1)[:n], 3000, 9000) * (np.sin(2 * np.pi * t / period - 0.6).clip(0, 1) ** 3) * 0.5
    x = x * sw + hiss
    return finish(np.stack([x, np.roll(x, 200)]), hp=80, peak_db=-3, fade_in=0.3, fade_out=0.3)


@sfx('water', 'Underwater rumble / muffled ambience (low-passed, pulsing)', rel_db=-17)
def underwater(seed=84, d=3.0):
    n = int(d * SR)
    t = np.arange(n) / SR
    x = ffilt(noise(d, seed)[:n], 30, 400, 3) * (0.7 + 0.3 * np.sin(2 * np.pi * 0.4 * t))
    x += 0.3 * np.sin(2 * np.pi * 52 * t)
    return finish(np.stack([x, np.roll(x, 140)]), hp=25, lp=600, peak_db=-3, fade_in=0.3, fade_out=0.4)


@sfx('water', 'Sinking gurgle: descending bubbly glug with filter close', rel_db=-12, aliases=('gurgle',))
def gurgle(seed=85, d=2.0):
    n = int(d * SR)
    t = np.arange(n) / SR
    x = ffilt(noise(d, seed)[:n], 80, 1500)
    glug = np.sin(2 * np.pi * np.cumsum(180 + 120 * np.sin(2 * np.pi * (5 + 4 * t) * t)) / SR)
    x = (x * 0.6 + glug * 0.5) * (0.5 + 0.5 * np.sin(2 * np.pi * 9 * t) ** 2) * np.exp(-t / 1.0)
    x = dsp.sweep_filter(x, 2500, 200, 2, 24)
    return finish(x, hp=40, peak_db=-2, fade_out=0.3, rev=dict(rt60=0.7, wet=0.2))


# =============================================================== ice / metal / glass / wood / stone
@sfx('material', 'Ice crack: sharp high crack followed by groaning low fracture', rel_db=-9, aliases=('ice_crack',))
def ice_crack(seed=90, d=1.5):
    n = int(d * SR)
    t = np.arange(n) / SR
    r = rng(seed)
    x = np.zeros(n)
    for k in range(6):
        t0 = k * 0.05 * r.random() + 0.0 if k else 0.0
        i = int(t0 * SR)
        L = int((0.004 + 0.012 * r.random()) * SR)
        c = ffilt(r.standard_normal(L), 3000, 12000) * np.exp(-np.arange(L) / (L / 3))
        x[i:i + L] += c * (1.0 if k == 0 else 0.5)
    x += 0.8 * modal(d, [(2400, 0.3, 0.05), (3700, 0.2, 0.04), (5100, 0.15, 0.03)])
    x += 0.7 * ffilt(noise(d, seed + 3)[:n], 60, 800) * np.exp(-t / 0.35) * np.clip(t / 0.03, 0, 1)
    x += 0.2 * np.sin(np.cumsum(2 * np.pi * (140 - 50 * t / d) / SR)) * np.exp(-t / 0.6)
    return finish(np.tanh(1.2 * x), hp=50, peak_db=-1.0, rev=dict(rt60=1.0, wet=0.22), fade_out=0.2)


@sfx('material', 'Ice shatter / glass-like tinkle shower', rel_db=-10, aliases=('shatter',))
def shatter(seed=91, d=1.4, glass=False):
    n = int(d * SR)
    t = np.arange(n) / SR
    r = rng(seed)
    x = ffilt(noise(d, seed)[:n], 1500, 11000) * np.exp(-t / 0.04)
    for k in range(45):
        t0 = r.random() ** 1.6 * 0.9
        f = (2500 if not glass else 3200) + 4500 * r.random()
        i = int(t0 * SR)
        L = int(0.15 * SR)
        m = modal(0.15, [(f, 1, 0.025), (f * 1.52, 0.4, 0.018)]) * (0.1 + 0.3 * r.random())
        x[i:i + L] += m[:max(0, n - i)]
    return finish(np.stack([x, np.roll(x, 50)]), hp=500, peak_db=-1.5, rev=dict(rt60=0.5, wet=0.15), fade_out=0.2)


@sfx('material', 'Ice scrape / hull grinding (noisy resonant groan, 1.5-3 s)', rel_db=-11, aliases=('ice_scrape',))
def ice_scrape(seed=92, d=2.0, strong=1.0):
    n = int(d * SR)
    t = np.arange(n) / SR
    base = noise(d, seed)[:n]
    fc = 500 + 700 * np.sin(2 * np.pi * 0.7 * t) + 200 * np.sin(2 * np.pi * 3.1 * t)
    x = sweep_bp(base, 450, 1300, 2.0, 30) * (0.6 + 0.4 * np.sin(2 * np.pi * 11 * t))
    x += 0.6 * ffilt(noise(d, seed + 1)[:n], 60, 300) * env_ar(d, 0.1, 0.5)
    x += 0.2 * np.sin(np.cumsum(2 * np.pi * (110 + 30 * np.sin(2 * np.pi * 0.5 * t)) / SR))
    x *= env_ar(d, 0.12, 0.35, 1.2, 1.5)[:n] * strong
    return finish(np.tanh(1.4 * x / (np.max(np.abs(x)) + 1e-9)), hp=40, peak_db=-2, rev=dict(rt60=0.9, wet=0.2), fade_out=0.15)


@sfx('material', 'Metal groan: slow creaking steel (hull strain)', rel_db=-12, aliases=('groan',))
def metal_groan(seed=93, d=2.4, f0=95.0):
    n = int(d * SR)
    t = np.arange(n) / SR
    f = f0 * (1 + 0.12 * np.sin(2 * np.pi * 0.45 * t + 0.7) + 0.03 * np.sin(2 * np.pi * 2.4 * t))
    ph = np.cumsum(2 * np.pi * f / SR)
    x = sum(np.sin(h * ph) / h ** 0.9 for h in range(1, 20))
    x *= 0.6 + 0.4 * np.sin(2 * np.pi * 7 * t) ** 2
    x = resonator(x, 420, 1.2) * 0.5 + x * 0.5
    x += 0.15 * ffilt(noise(d, seed)[:n], 400, 3000) * (0.5 + 0.5 * np.sin(2 * np.pi * 13 * t))
    x *= env_ar(d, 0.35, 0.4, 1.3, 1.6)[:n]
    return finish(np.tanh(1.3 * x / np.max(np.abs(x))), hp=40, peak_db=-2, rev=dict(rt60=1.1, wet=0.22), fade_out=0.3)


@sfx('material', 'Metal clang (anvil/pipe hit, inharmonic bell-like)', rel_db=-9, aliases=('clang',))
def metal_clang(seed=94, f=210.0, d=1.6, size=1.0):
    x = modal(d, [(1.0, 1.0, 0.7), (2.41, 0.9, 0.5), (3.87, 0.8, 0.35), (5.32, 0.6, 0.25), (7.1, 0.4, 0.18), (9.3, 0.25, 0.12), (12.4, 0.12, 0.08)], f * size)
    x += ffilt(noise(d, seed)[:len(x)], 1500, 10000) * expdecay(d, 0.01)[:len(x)] * 0.9
    x += 0.4 * ffilt(noise(d, seed + 1)[:len(x)], 100, 800) * expdecay(d, 0.03)[:len(x)]
    return finish(np.tanh(1.2 * x / np.max(np.abs(x))), hp=60, peak_db=-1.0, rev=dict(rt60=0.9, wet=0.2), fade_out=0.25)


@sfx('material', 'Metal scrape / screech (hull tearing), short', rel_db=-11, aliases=('screech',))
def metal_screech(seed=95, d=0.8):
    n = int(d * SR)
    t = np.arange(n) / SR
    f = 900 + 1700 * (t / d) ** 1.4 + 120 * np.sin(2 * np.pi * 31 * t)
    ph = np.cumsum(2 * np.pi * f / SR)
    x = np.sign(np.sin(ph)) * 0.5 + np.sin(2.01 * ph) * 0.4
    x += 0.5 * ffilt(noise(d, seed)[:n], 1500, 9000)
    x *= env_ar(d, 0.05, 0.6)[:n] * (0.7 + 0.3 * np.sin(2 * np.pi * 47 * t))
    return finish(ffilt(x, 600, 9000), hp=500, peak_db=-2, sat=0.2, rev=dict(rt60=0.5, wet=0.15))


@sfx('material', 'Chain rattle / clink (several links)', rel_db=-13, aliases=('chain',))
def chain_rattle(seed=96, d=0.9):
    n = int(d * SR)
    r = rng(seed)
    x = np.zeros(n)
    for k in range(int(d * 22)):
        t0 = r.random() ** 0.8 * (d - 0.1)
        f = 1800 + 3000 * r.random()
        m = modal(0.1, [(f, 1, 0.015), (f * 1.58, 0.5, 0.012), (f * 2.4, 0.25, 0.008)]) * (0.2 + 0.8 * r.random())
        i = int(t0 * SR)
        x[i:i + len(m)] += m[:max(0, n - i)]
    return finish(np.stack([x, np.roll(x, 40)]), hp=500, peak_db=-2, rev=dict(rt60=0.4, wet=0.12))


@sfx('material', 'Lock / latch clunk (heavy metal bolt engaging)', rel_db=-10, aliases=('lock',))
def lock_clunk(seed=97):
    d = 0.5
    n = int(d * SR)
    t = np.arange(n) / SR
    x = modal(d, [(160, 1, 0.07), (340, 0.6, 0.05), (720, 0.4, 0.04), (1500, 0.2, 0.03)])
    x += 0.7 * ffilt(noise(d, seed)[:n], 800, 7000) * expdecay(d, 0.006)[:n]
    k = int(0.13 * SR)
    x[k:] += 0.6 * (modal(d, [(210, 1, 0.05), (450, 0.5, 0.04), (1900, 0.3, 0.02)])[:n - k] + 0.5 * ffilt(noise(d, seed + 1)[:n - k], 1000, 8000) * expdecay(d, 0.005)[:n - k])
    return finish(x, hp=60, peak_db=-1.5, rev=dict(rt60=0.4, wet=0.14))


@sfx('material', 'Glass clink / toast', rel_db=-13, aliases=('clink',))
def glass_clink(seed=98, f=2800.0):
    d = 0.9
    x = modal(d, [(1.0, 1.0, 0.25), (2.32, 0.5, 0.16), (4.1, 0.3, 0.1), (6.3, 0.15, 0.06)], f)
    x += 0.5 * ffilt(noise(d, seed)[:len(x)], 3000, 12000) * expdecay(d, 0.004)[:len(x)]
    return finish(x, hp=600, peak_db=-2, rev=dict(rt60=0.5, wet=0.15), fade_out=0.15)


@sfx('material', 'Wood crack / creak (plank stress)', rel_db=-12, aliases=('creak',))
def wood_creak(seed=99, d=1.2):
    n = int(d * SR)
    t = np.arange(n) / SR
    f = 160 + 60 * np.sin(2 * np.pi * 1.3 * t) + 90 * t / d
    x = np.sign(np.sin(np.cumsum(2 * np.pi * f / SR))) * 0.4
    x = resonator(x, 800 + 300 * np.sin(1.7 * t[len(t) // 2]), 3.0) * 1.2 + 0.3 * x
    x *= (0.3 + 0.7 * (np.sin(2 * np.pi * 14 * t) > 0.0)) * env_ar(d, 0.2, 0.5)[:n]
    return finish(ffilt(x, 120, 3500), hp=80, peak_db=-2, rev=dict(rt60=0.4, wet=0.1))


@sfx('material', 'Rope/cloth rustle', rel_db=-17)
def rustle(seed=100, d=0.5):
    n = int(d * SR)
    r = rng(seed)
    x = ffilt(noise(d, seed)[:n], 2000, 9000)
    x *= np.abs(ffilt(noise(d, seed + 1)[:n], None, 40, 2)) / 0.03 * env_ar(d, 0.05, 0.5)[:n]
    return finish(x, hp=1500, peak_db=-3, fade_out=0.05)


@sfx('material', 'Footstep (hard floor) single', rel_db=-16, aliases=('step',))
def footstep(seed=101, hard=1.0):
    d = 0.18
    n = int(d * SR)
    t = np.arange(n) / SR
    x = np.sin(np.cumsum(2 * np.pi * (90 + 60 * np.exp(-t / 0.02)) / SR)) * np.exp(-t / 0.04) + 0.6 * ffilt(noise(d, seed)[:n], 300, 3000 * hard) * np.exp(-t / 0.015)
    return finish(x, hp=50, peak_db=-2, rev=dict(rt60=0.25, wet=0.08))


@sfx('material', 'Cardboard/crate drop-and-tumble (3 thumps)', rel_db=-12)
def tumble(seed=102):
    out = np.zeros(int(1.1 * SR))
    for k, (t0, g) in enumerate(((0.0, 1.0), (0.22, 0.6), (0.38, 0.35), (0.5, 0.2))):
        place(out, I.tom(95.0 + 20 * k, 0.25, seed + k), t0, g)
    return finish(out, hp=50, peak_db=-2, rev=dict(rt60=0.4, wet=0.1))


# =============================================================== fire / steam / explosion / thunder / wind / electricity
@sfx('element', 'Explosion: sharp crack, fireball roar, sub boom, debris rain', rel_db=-7, aliases=('explosion',))
def explosion(seed=110, d=3.0, size=1.0):
    n = int(d * SR)
    t = np.arange(n) / SR
    crack = ffilt(noise(d, seed)[:n], 700, 11000) * np.exp(-t / 0.02) * 1.2
    roar = ffilt(noise(d, seed + 1)[:n], 40, 2500 * size) * np.exp(-t / (0.5 * size)) * np.clip(t / 0.01, 0, 1)
    sub = np.sin(np.cumsum(2 * np.pi * (28 + 60 * np.exp(-t / 0.2)) / SR)) * np.exp(-t / (0.9 * size))
    r = rng(seed)
    deb = np.zeros(n)
    for k in range(int(40 * size)):
        t0 = 0.2 + r.random() * 2.0
        i = int(t0 * SR)
        L = int(0.03 * SR)
        deb[i:i + L] += (ffilt(r.standard_normal(L), 1000, 6000) * np.exp(-np.arange(L) / (L / 4)) * 0.15 * (1 - t0 / 3))[:max(0, n - i)]
    x = np.tanh(1.6 * (crack * 0.7 + roar * 1.0 + sub * 1.2)) + deb
    return finish(np.stack([x, np.roll(x, 70)]), hp=22, peak_db=-1.0, rev=dict(rt60=1.6, wet=0.3), fade_out=0.5)


@sfx('element', 'Small pop-explosion (firecracker / bomb gag)', rel_db=-8)
def explosion_small(seed=111):
    return explosion(seed, 1.2, 0.35)


@sfx('element', 'Fire crackle (embers) bed, 2 s', rel_db=-17, aliases=('fire',))
def fire_crackle(seed=112, d=2.0):
    n = int(d * SR)
    r = rng(seed)
    x = ffilt(noise(d, seed)[:n], 200, 1400) * 0.15
    for k in range(int(d * 40)):
        i = int(r.random() * (n - 800))
        L = int((0.002 + 0.01 * r.random()) * SR)
        x[i:i + L] += ffilt(r.standard_normal(L), 1000 + 2000 * r.random(), 9000) * np.exp(-np.arange(L) / (L / 3)) * r.random() ** 2 * 2
    return finish(np.stack([x, np.roll(x, 90)]), hp=150, peak_db=-3, fade_in=0.1, fade_out=0.15)


@sfx('element', 'Steam release / hiss with pressure drop', rel_db=-12, aliases=('steam',))
def steam_hiss(seed=113, d=1.4):
    n = int(d * SR)
    t = np.arange(n) / SR
    x = ffilt(noise(d, seed)[:n], 2500, 12000) * (np.clip(t / 0.03, 0, 1) * np.exp(-t / 0.6) + 0.1)
    x += 0.3 * ffilt(noise(d, seed + 1)[:n], 600, 3000) * np.exp(-t / 0.3)
    return finish(np.stack([x, np.roll(x, 70)]), hp=600, peak_db=-2, fade_out=0.3, rev=dict(rt60=0.5, wet=0.12))


@sfx('element', 'Thunder roll (distant, long)', rel_db=-12, aliases=('thunder',))
def thunder(seed=114, d=4.0):
    n = int(d * SR)
    t = np.arange(n) / SR
    x = ffilt(noise(d, seed)[:n], 25, 400, 3)
    r = rng(seed)
    e = np.exp(-t / 1.5) * np.clip(t / 0.15, 0, 1)
    for k in range(4):
        t0 = 0.3 + k * 0.5 + r.random() * 0.3
        e += 0.5 * np.exp(-np.maximum(t - t0, 0) / 0.6) * (t > t0) * (0.7 ** k)
    x = x * e + 0.15 * ffilt(noise(d, seed + 1)[:n], 1500, 6000) * np.exp(-t / 0.05)
    return finish(np.stack([x, np.roll(x, 150)]), hp=20, peak_db=-1.5, fade_out=0.8, rev=dict(rt60=2.0, wet=0.2))


@sfx('element', 'Wind gust (swells in and out)', rel_db=-18, aliases=('wind',))
def wind(seed=115, d=3.0):
    n = int(d * SR)
    t = np.arange(n) / SR
    x = sweep_bp(noise(d, seed)[:n], 250, 900, 2.5, 30) * (0.5 + 0.5 * np.sin(np.pi * t / d) ** 2)
    x += 0.2 * ffilt(noise(d, seed + 1)[:n], 1500, 5000) * np.sin(np.pi * t / d) ** 3
    return finish(np.stack([x, np.roll(x, 180)]), hp=100, peak_db=-3, fade_in=0.2, fade_out=0.4)


@sfx('element', 'Electric zap / spark', rel_db=-11, aliases=('zap',))
def zap(seed=116, d=0.35):
    n = int(d * SR)
    t = np.arange(n) / SR
    x = ffilt(np.sign(np.sin(2 * np.pi * (1200 + 3000 * np.random.default_rng(seed).random()) * t * (1 + 3 * np.exp(-t / 0.05)))) + noise(d, seed)[:n], 800, 9000)
    x *= np.exp(-t / 0.1) * (0.6 + 0.4 * np.sin(2 * np.pi * 120 * t) ** 2)
    return finish(x, hp=500, peak_db=-2, sat=0.3, rev=dict(rt60=0.3, wet=0.1))


@sfx('element', 'VHS rewind/tracking glitch (noise bars + pitch warble)', rel_db=-12, aliases=('vhs',))
def vhs_glitch(seed=117, d=1.0):
    n = int(d * SR)
    t = np.arange(n) / SR
    x = ffilt(noise(d, seed)[:n], 200, 7000)
    x *= (0.3 + 0.7 * (np.sin(2 * np.pi * 9 * t + 2 * np.sin(2 * np.pi * 1.3 * t)) > 0.2))
    x += 0.4 * np.sin(np.cumsum(2 * np.pi * (180 + 600 * np.abs(np.sin(2 * np.pi * 2.3 * t))) / SR)) * np.exp(-t / 0.6)
    return finish(dsp.bitcrush(x / np.max(np.abs(x)), 7, 2), hp=100, peak_db=-2, fade_out=0.05)


@sfx('element', 'Static / radio noise burst', rel_db=-16, aliases=('static',))
def static_burst(seed=118, d=0.35):
    n = int(d * SR)
    x = ffilt(noise(d, seed)[:n], 500, 9000) * (np.random.default_rng(seed).random(n) > 0.3) * env_ar(d, 0.01, 0.2)[:n]
    return finish(x, hp=400, peak_db=-3, fade_out=0.03)


# =============================================================== crowd / animals / body
@sfx('crowd', 'Crowd gasp (breathy collective inhale, no speech)', rel_db=-12, aliases=('gasp',))
def crowd_gasp(seed=120, d=0.9):
    n = int(d * SR)
    t = np.arange(n) / SR
    x = ffilt(noise(d, seed)[:n], 500, 3500)
    x = resonator(x, 900, 0.9) * 0.4 + x * 0.8
    x *= np.sin(np.pi * np.clip(t / d, 0, 1)) ** 1.5 * (t / d) ** 0.4
    return finish(np.stack([x, np.roll(x, 250)]), hp=300, peak_db=-2, rev=dict(rt60=0.8, wet=0.2), fade_out=0.2)


@sfx('crowd', 'Crowd murmur / walla bed (formant-filtered noise, no words)', rel_db=-20, aliases=('walla',))
def crowd_murmur(seed=121, d=3.0):
    n = int(d * SR)
    t = np.arange(n) / SR
    x = np.zeros(n)
    r = rng(seed)
    for k in range(18):
        f1 = 300 + 400 * r.random()
        f2 = 1200 + 1000 * r.random()
        s = ffilt(noise(d, seed + k)[:n], 100, 3500)
        s = resonator(s, f1, 3) + 0.6 * resonator(s, f2, 3)
        mod = 0.5 + 0.5 * np.sin(2 * np.pi * (2 + 4 * r.random()) * t + 6 * r.random())
        x += s * mod
    return finish(np.stack([x, np.roll(x, 300)]), hp=150, peak_db=-4, fade_in=0.3, fade_out=0.4)


@sfx('crowd', 'Crowd cheer / roar (swell, noise-based, no words)', rel_db=-11, aliases=('cheer',))
def crowd_cheer(seed=122, d=2.0):
    n = int(d * SR)
    t = np.arange(n) / SR
    x = crowd_murmur(seed, d)[0][:n] * 3 if False else ffilt(noise(d, seed)[:n], 300, 6000)
    x = resonator(x, 1100, 0.7) * 0.5 + x * 0.6
    sh = (0.6 + 0.4 * ffilt(noise(d, seed + 1)[:n], None, 12, 2) * 80)
    x *= env_ar(d, 0.25, 0.3, 1.3, 1.8)[:n] * np.clip(sh, 0.3, 1.3)
    return finish(np.stack([x, np.roll(x, 300)]), hp=200, peak_db=-2, rev=dict(rt60=1.0, wet=0.25), fade_out=0.4)


@sfx('crowd', 'Applause (dense claps)', rel_db=-14, aliases=('applause',))
def applause(seed=123, d=2.5):
    n = int(d * SR)
    r = rng(seed)
    x = np.zeros(n)
    env = env_ar(d, 0.3, 0.35, 1.2, 1.6)
    for k in range(int(d * 220)):
        t0 = r.random() * d
        i = int(t0 * SR)
        L = int(0.012 * SR)
        c = ffilt(r.standard_normal(L), 900 + 1500 * r.random(), 7000) * np.exp(-np.arange(L) / (L / 4))
        x[i:i + L] += c[:max(0, n - i)] * env[min(i, n - 1)] * (0.3 + 0.7 * r.random())
    return finish(np.stack([x, np.roll(x, 200)]), hp=300, peak_db=-3, rev=dict(rt60=0.8, wet=0.2), fade_out=0.3)


@sfx('animal', 'Seagull cry (two harmonic-glide screams)', rel_db=-14, aliases=('gull',))
def seagull(seed=124, f0=1500.0):
    out = np.zeros(int(1.6 * SR))
    for k, (t0, dd, ff) in enumerate(((0.0, 0.5, 1.0), (0.6, 0.55, 0.92), (1.2, 0.3, 0.85))):
        n = int(dd * SR)
        t = np.arange(n) / SR
        f = f0 * ff * (1.25 - 0.5 * (t / dd) ** 0.8 + 0.1 * np.sin(2 * np.pi * 30 * t))
        ph = np.cumsum(2 * np.pi * f / SR)
        x = np.sin(ph) + 0.6 * np.sin(2 * ph) + 0.3 * np.sin(3 * ph) + 0.15 * ffilt(noise(dd, seed + k)[:n], 1500, 7000)
        x *= np.sin(np.pi * t / dd) ** 0.8
        i = int(t0 * SR)
        out[i:i + n] += x
    return finish(out, hp=500, peak_db=-2, rev=dict(rt60=1.0, wet=0.25), fade_out=0.2)


@sfx('animal', 'Dog bark-ish yip (short noisy formant burst)', rel_db=-13)
def yip(seed=125):
    d = 0.2
    n = int(d * SR)
    t = np.arange(n) / SR
    f = 700 * (1 + 0.6 * np.exp(-t / 0.05))
    ph = np.cumsum(2 * np.pi * f / SR)
    x = sum(np.sin(h * ph) / h for h in range(1, 12))
    x = resonator(x, 1300, 1.5) * 0.7 + 0.3 * ffilt(noise(d, seed)[:n], 800, 5000)
    return finish(x * np.exp(-t / 0.07), hp=300, peak_db=-2, fade_out=0.02)


@sfx('body', 'Heartbeat single thump-thump (for a close-up)', rel_db=-12)
def heartbeat_single(seed=126):
    out = np.zeros(int(0.7 * SR))
    for t0, g in ((0.0, 1.0), (0.26, 0.7)):
        h = I.soft_kick(52.0, 0.25, seed) * g
        out[int(t0 * SR):int(t0 * SR) + len(h)] += h
    return finish(out, hp=25, peak_db=-1.5, rev=dict(rt60=0.3, wet=0.08))


@sfx('body', 'Sweat-drop / gulp tension plink (single low bell tick)', rel_db=-15)
def tension_tick(seed=127):
    d = 0.5
    x = modal(d, [(880, 1, 0.12), (1320, 0.4, 0.08), (2640, 0.2, 0.05)])
    return finish(x, hp=300, peak_db=-2, rev=dict(rt60=0.9, wet=0.3), fade_out=0.15)


@sfx('body', 'Sniff / sharp inhale gag (short noise)', rel_db=-16)
def sniff(seed=128):
    d = 0.25
    n = int(d * SR)
    x = ffilt(noise(d, seed)[:n], 1500, 9000) * env_ar(d, 0.08, 0.6)[:n]
    return finish(x, hp=1000, peak_db=-3, fade_out=0.03)


@sfx('body', 'Clock tick-tock (pair)', rel_db=-15, aliases=('clock',))
def clock_tick(seed=129):
    out = np.zeros(int(0.7 * SR))
    for t0, f, g in ((0.0, 2200.0, 1.0), (0.5, 1800.0, 0.8)):
        d = 0.06
        t = tt(d)
        x = (np.sin(2 * np.pi * f * t) + 0.5 * ffilt(noise(d, seed + int(f))[:len(t)], 1500, 6000)) * np.exp(-t / 0.006) * g
        out[int(t0 * SR):int(t0 * SR) + len(x)] += x
    return finish(out, hp=600, peak_db=-2, rev=dict(rt60=0.3, wet=0.08))


@sfx('material', 'Coin drop / coins clatter on table', rel_db=-12, aliases=('coins',))
def coins_drop(seed=130, d=1.0):
    n = int(d * SR)
    r = rng(seed)
    x = np.zeros(n)
    t0 = 0.0
    for k in range(14):
        f = 3200 + 1600 * r.random()
        m = modal(0.25, [(f, 1, 0.07), (f * 1.62, 0.5, 0.05), (f * 2.45, 0.25, 0.03)]) * (0.9 ** k)
        i = int(t0 * SR)
        x[i:i + len(m)] += m[:max(0, n - i)]
        t0 += 0.18 * (0.85 ** k) + 0.01 * r.random()
    return finish(x, hp=800, peak_db=-2, rev=dict(rt60=0.4, wet=0.12), fade_out=0.15)


@sfx('material', 'Paper shuffle / page flip', rel_db=-17)
def paper(seed=131, d=0.4):
    n = int(d * SR)
    x = ffilt(noise(d, seed)[:n], 1500, 10000) * np.abs(ffilt(noise(d, seed + 1)[:n], None, 60, 2)) / 0.05 * env_ar(d, 0.03, 0.4)[:n]
    return finish(x, hp=1500, peak_db=-3, fade_out=0.05)


@sfx('material', 'Stamp / rubber-stamp thunk + ink slap', rel_db=-11, aliases=('stamp',))
def stamp(seed=132):
    d = 0.3
    n = int(d * SR)
    t = np.arange(n) / SR
    x = np.sin(np.cumsum(2 * np.pi * (110 + 80 * np.exp(-t / 0.015)) / SR)) * np.exp(-t / 0.06)
    x += 0.6 * ffilt(noise(d, seed)[:n], 400, 4000) * np.exp(-t / 0.01)
    return finish(np.tanh(1.5 * x), hp=60, peak_db=-1.5, rev=dict(rt60=0.3, wet=0.08))
