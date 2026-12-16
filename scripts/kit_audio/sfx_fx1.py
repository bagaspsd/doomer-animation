"""kit_audio.sfx_fx1 - transitions, risers, impacts, UI/pop sounds, cartoon & comedy effects."""
from __future__ import annotations

import numpy as np

from . import dsp, instruments as I
from .dsp import SR, expdecay, ffilt, noise, resonator, rng, tt
from .sfx_core import (env_ar, finish, lin_sweep, modal, place, sfx, stereo_pan_sweep, sweep_bp, tone_sweep)


# =============================================================== transitions: whooshes / swishes
@sfx('transition', 'Fast rising air whoosh for hard cuts (stereo, noise sweep + faint tonal body)', rel_db=-13, aliases=('whoosh',))
def whoosh_fast(seed=1, d=0.34, f0=350.0, f1=5200.0, bright=1.0, rise=True, pan=(-0.5, 0.5)):
    n = int(d * SR)
    x = noise(d, seed)[:n]
    if not rise:
        f0, f1 = f1, f0
    a = sweep_bp(x, f0, f1 * bright, width=2.2)
    a *= env_ar(d, 0.02, 0.62 if rise else 0.35, 1.8, 2.4)[:n]
    body = tone_sweep(d, f0 * 0.5, f1 * 0.12, 1.0, ((1, 1.0), (2, 0.2))) * env_ar(d, 0.03, 0.6, 2, 2.5)[:n] * 0.06
    air = ffilt(noise(d, seed + 7)[:n], 6000, None) * env_ar(d, 0.02, 0.7, 2, 3)[:n] * 0.12
    s = stereo_pan_sweep(a + body + air, pan[0], pan[1], 1.0)
    return finish(s, hp=120, peak_db=-1.5, fade_out=0.02, rev=dict(rt60=0.25, wet=0.12))


@sfx('transition', 'Slow cinematic whoosh/pass-by, longer and deeper', rel_db=-13)
def whoosh_slow(seed=2, d=0.9, f0=180.0, f1=2600.0):
    n = int(d * SR)
    x = noise(d, seed)[:n]
    a = sweep_bp(x, f0, f1, width=2.8, blocks=36) * env_ar(d, 0.1, 0.55, 2.0, 2.2)[:n]
    low = tone_sweep(d, 70, 38, 0.7, ((1, 1.0), (2, 0.3))) * env_ar(d, 0.1, 0.5, 2, 2)[:n] * 0.2
    s = stereo_pan_sweep(a + low, -0.7, 0.7, 1.3)
    return finish(s, hp=40, peak_db=-1.5, fade_out=0.05, rev=dict(rt60=0.5, wet=0.18))


@sfx('transition', 'Falling whoosh (pull-out / zoom-away)', rel_db=-13)
def whoosh_down(seed=3, d=0.45):
    return whoosh_fast(seed, d, 4800.0, 300.0, 1.0, True, (0.4, -0.4))


@sfx('transition', 'Very short high swish (cloth/blade, caption slide)', rel_db=-15, aliases=('swish',))
def swish(seed=4, d=0.14, bright=1.0):
    n = int(d * SR)
    x = ffilt(noise(d, seed)[:n], 2500, 11000 * bright)
    x = x * env_ar(d, 0.01, 0.4, 1.5, 2.5)[:n]
    x += 0.2 * sweep_bp(noise(d, seed + 1)[:n], 1800, 7000, 1.8, 12) * env_ar(d, 0.01, 0.5, 1.5, 2)[:n]
    return finish(dsp.pan2(x, 0.0) if False else x, hp=800, peak_db=-2, fade_out=0.015)


@sfx('transition', 'Swipe transition (whoosh with a pan sweep and a soft tail pop)', rel_db=-12, aliases=('swipe',))
def swipe(seed=5, d=0.28, left_to_right=True):
    s = whoosh_fast(seed, d, 600.0, 7000.0, 1.0, True, (-0.9, 0.9) if left_to_right else (0.9, -0.9))
    pop_ = tone_sweep(0.05, 900, 300, 1.0) * np.exp(-tt(0.05) / 0.015) * 0.3
    s = np.pad(s, ((0, 0), (0, len(pop_))))
    s[:, -len(pop_):] += pop_
    return finish(s, hp=120, peak_db=-1.5)


@sfx('transition', 'Heavy whoosh + low thump for hard scene changes (boom-whoosh)', rel_db=-9)
def whoosh_impact(seed=6, d=0.55):
    w = whoosh_fast(seed, d * 0.7, 250, 3500)
    tail = int(0.3 * SR)
    th = I.kick(44.0, 0.5, 0.8, seed) * 0.9
    out = np.zeros((2, int(d * SR) + len(th)))
    out[:, :w.shape[1]] += w * 0.7
    out[:, int(d * 0.62 * SR):int(d * 0.62 * SR) + len(th)] += th
    return finish(out, hp=28, sat=0.3, peak_db=-1.0, rev=dict(rt60=0.5, wet=0.2))


@sfx('transition', 'Air burst / puff (short broadband)', rel_db=-14)
def air_burst(seed=7, d=0.22):
    n = int(d * SR)
    x = ffilt(noise(d, seed)[:n], 400, 7000) * expdecay(d, 0.05, SR, 0.004)[:n]
    return finish(x, hp=200, peak_db=-2, rev=dict(rt60=0.3, wet=0.15))


@sfx('transition', 'Whoosh pass-by left to right with doppler-ish pitch drop', rel_db=-12)
def whoosh_pass(seed=8, d=0.7):
    n = int(d * SR)
    x = noise(d, seed)[:n]
    a = sweep_bp(x, 2400, 500, 2.0, 30)
    a *= np.sin(np.pi * np.arange(n) / n) ** 2.5
    return finish(stereo_pan_sweep(a, -1, 1, 1.0), hp=100, peak_db=-1.5, rev=dict(rt60=0.35, wet=0.12))


# =============================================================== risers / downlifters / stingers
@sfx('riser', 'Tension riser: noise sweep + rising tone cluster + accelerating tremolo (1-4 s)', rel_db=-14)
def riser(seed=10, d=2.0, f0=250.0, f1=7000.0, tonal=True):
    n = int(d * SR)
    t = np.arange(n) / SR
    x = sweep_bp(noise(d, seed)[:n], f0, f1, 3.0, 40)
    trem = 0.6 + 0.4 * np.sin(2 * np.pi * np.cumsum(4 + 20 * (t / d) ** 2) / SR)
    e = (t / d) ** 2.0
    y = x * e * trem
    if tonal:
        y += 0.25 * tone_sweep(d, 220, 1760, 1.5, ((1, 1.0), (2, 0.5), (3, 0.25))) * e
    return finish(np.stack([y, np.roll(y, 40)]), hp=150, peak_db=-1.5, fade_out=0.015)


@sfx('riser', 'Falling downlifter / reverse swell tail', rel_db=-15)
def downlifter(seed=11, d=1.4):
    n = int(d * SR)
    t = np.arange(n) / SR
    x = sweep_bp(noise(d, seed)[:n], 6000, 200, 3.0, 30) * (1 - t / d) ** 1.5 * np.clip(t / 0.01, 0, 1)
    x += 0.2 * tone_sweep(d, 1200, 150, 1.2, ((1, 1), (2, 0.3))) * (1 - t / d) ** 2
    return finish(np.stack([x, np.roll(x, 30)]), hp=100, peak_db=-1.5)


@sfx('riser', 'Reverse cymbal swell that ends at the cut', rel_db=-14)
def reverse_cymbal(seed=12, d=1.5):
    c = I.cymbal(d * 1.4, seed)[: int(d * SR)]
    c = c[::-1].copy()
    c *= np.linspace(0, 1, len(c)) ** 0.7
    return finish(np.stack([c, np.roll(c, 25)]), hp=400, peak_db=-1.5, fade_out=0.004)


@sfx('riser', 'Snare-roll build (accelerating)', rel_db=-12)
def snare_roll(seed=13, d=1.6):
    out = np.zeros(int((d + 0.3) * SR))
    t = 0.0
    k = 0
    while t < d:
        g = 0.2 + 0.8 * (t / d)
        h = I.snare(0.12, seed + k) * g
        i = int(t * SR)
        out[i:i + len(h)] += h[:len(out) - i]
        t += 0.14 - 0.1 * (t / d)
        k += 1
    return finish(out, hp=150, peak_db=-1.5, rev=dict(rt60=0.35, wet=0.15))


@sfx('riser', 'Heartbeat-style double thump riser for suspense (1-3 s)', rel_db=-12)
def heartbeat(seed=14, d=2.0, bpm0=60, bpm1=110):
    out = np.zeros(int((d + 0.5) * SR))
    t = 0.0
    while t < d:
        bpm = bpm0 + (bpm1 - bpm0) * t / d
        g = 0.5 + 0.5 * t / d
        for off, gg in ((0, 1.0), (0.17 * 60 / bpm * 2.2, 0.6)):
            h = I.soft_kick(48.0, 0.28, seed) * g * gg
            i = int((t + off) * SR)
            out[i:i + len(h)] += h[:len(out) - i]
        t += 60 / bpm
    return finish(out, hp=25, peak_db=-1.5, rev=dict(rt60=0.3, wet=0.1))


# =============================================================== impacts
@sfx('impact', 'Cinematic boom: sub drop + noise burst + room tail (hero impacts, title slams)', rel_db=-7, aliases=('boom',))
def impact_boom(seed=20, d=2.2, f0=75.0, f1=26.0):
    n = int(d * SR)
    t = np.arange(n) / SR
    ph = np.cumsum(2 * np.pi * (f1 + (f0 - f1) * np.exp(-t / 0.18)) / SR)
    sub = np.sin(ph) * np.exp(-t / 0.7)
    body = ffilt(noise(d, seed)[:n], 40, 600) * np.exp(-t / 0.3) * 1.0
    crack = ffilt(noise(d, seed + 1)[:n], 800, 9000) * np.exp(-t / 0.03) * 0.9
    x = np.tanh(1.8 * (sub + 0.4 * body)) + crack
    return finish(np.stack([x, x]), hp=22, peak_db=-1.0, rev=dict(rt60=1.0, wet=0.3), fade_out=0.1)


@sfx('impact', 'Short punchy hit (thud + snap), for caption/graphic slams', rel_db=-9, aliases=('hit',))
def hit_punch(seed=21, d=0.35):
    n = int(d * SR)
    t = np.arange(n) / SR
    ph = np.cumsum(2 * np.pi * (60 + 140 * np.exp(-t / 0.02)) / SR)
    x = np.sin(ph) * np.exp(-t / 0.09) + 0.5 * ffilt(noise(d, seed)[:n], 600, 6000) * np.exp(-t / 0.012)
    return finish(np.tanh(2 * x), hp=30, peak_db=-1.0, rev=dict(rt60=0.3, wet=0.1))


@sfx('impact', 'Dull thud (body fall / heavy object drop)', rel_db=-9)
def thud(seed=22, d=0.4):
    n = int(d * SR)
    t = np.arange(n) / SR
    x = np.sin(np.cumsum(2 * np.pi * (50 + 60 * np.exp(-t / 0.03)) / SR)) * np.exp(-t / 0.1)
    x += 0.6 * ffilt(noise(d, seed)[:n], 80, 500) * np.exp(-t / 0.03)
    return finish(x, hp=25, peak_db=-1.0, rev=dict(rt60=0.3, wet=0.08))


@sfx('impact', 'Trailer-style braam stab (detuned low brass cluster)', rel_db=-9)
def braam(seed=23, d=1.6, m=34):
    n = int(d * SR)
    x = np.zeros(n)
    for dm in (0, 0.07, -0.08, 12.04, 7.02):
        x[:n] += I.brass(m + dm, d, seed + int(dm * 10), 0.7)[:n] * (0.5 if dm in (12.04, 7.02) else 1.0)
    x = np.tanh(2.2 * x) * np.exp(-np.arange(n) / SR / 0.9)
    return finish(np.stack([x, np.roll(x, 60)]), hp=30, peak_db=-1.0, rev=dict(rt60=1.1, wet=0.25), fade_out=0.15)


@sfx('impact', 'Slam (door / lid / vault) - wood+metal transient with room', rel_db=-8, aliases=('door_slam',))
def slam(seed=24, d=0.8):
    n = int(d * SR)
    t = np.arange(n) / SR
    x = ffilt(noise(d, seed)[:n], 80, 3000) * np.exp(-t / 0.05)
    x += modal(d, [(110, 1.0, 0.12), (230, 0.6, 0.09), (410, 0.4, 0.06), (870, 0.25, 0.04)])
    x += 0.5 * ffilt(noise(d, seed + 1)[:n], 2000, 9000) * np.exp(-t / 0.008)
    return finish(np.tanh(1.5 * x), hp=40, peak_db=-1.0, rev=dict(rt60=0.5, wet=0.2))


@sfx('impact', 'Cartoon BONK: hollow wooden/plastic tonk with pitch drop', rel_db=-9, aliases=('bonk',))
def cartoon_bonk(seed=25, f=620.0):
    d = 0.35
    n = int(d * SR)
    t = np.arange(n) / SR
    fe = f * (1 + 0.35 * np.exp(-t / 0.03))
    x = np.sin(np.cumsum(2 * np.pi * fe / SR)) * np.exp(-t / 0.09)
    x += 0.4 * np.sin(np.cumsum(2 * np.pi * fe * 2.4 / SR)) * np.exp(-t / 0.03)
    x += 0.5 * ffilt(noise(d, seed)[:n], 900, 5000) * np.exp(-t / 0.004)
    return finish(resonator(x, f * 1.1, 1.2) * 0.4 + x, hp=120, peak_db=-1.5, sat=0.15, rev=dict(rt60=0.25, wet=0.1))


@sfx('impact', 'Cartoon impact: "dunk" metal-pan clang', rel_db=-9, aliases=('pan_clang',))
def cartoon_clang(seed=26, f=480.0, d=1.0):
    x = modal(d, [(1.0, 1.0, 0.35), (2.32, 0.7, 0.22), (3.76, 0.5, 0.15), (5.4, 0.35, 0.1), (7.1, 0.2, 0.07)], f)
    x += ffilt(noise(d, seed)[:len(x)], 1500, 9000) * expdecay(d, 0.008)[:len(x)] * 0.8
    return finish(x, hp=100, peak_db=-1.0, rev=dict(rt60=0.5, wet=0.18), fade_out=0.08)


@sfx('impact', 'Smash/crunch of breaking wood or crates (layered cracks)', rel_db=-9)
def crunch(seed=27, d=0.8, size=1.0):
    n = int(d * SR)
    t = np.arange(n) / SR
    x = np.zeros(n)
    r = rng(seed)
    for k in range(int(10 * size)):
        t0 = r.random() * 0.25
        i = int(t0 * SR)
        L = int((0.01 + 0.04 * r.random()) * SR)
        seg = ffilt(r.standard_normal(L), 300 + 1500 * r.random(), 5000 + 4000 * r.random()) * np.exp(-np.arange(L) / (L / 4))
        x[i:i + L] += seg[:max(0, n - i)] * (0.4 + 0.6 * r.random())
    x += 0.8 * ffilt(noise(d, seed + 3)[:n], 80, 900) * np.exp(-t / 0.06)
    return finish(np.tanh(1.5 * x), hp=60, peak_db=-1.0, rev=dict(rt60=0.4, wet=0.12))


# =============================================================== UI / pops / ticks
@sfx('ui', 'Bubble pop (caption pop-in, text appearing)', rel_db=-14, aliases=('pop',))
def pop(seed=30, f=620.0, d=0.12, bright=1.0):
    n = int(d * SR)
    t = np.arange(n) / SR
    fe = f * (0.6 + 1.2 * (1 - np.exp(-t / 0.012)))
    x = np.sin(np.cumsum(2 * np.pi * fe / SR)) * np.exp(-t / 0.028)
    x += 0.35 * bright * ffilt(noise(d, seed)[:n], 1500, 7000) * np.exp(-t / 0.003)
    return finish(x, hp=150, peak_db=-2, fade_out=0.015, rev=dict(rt60=0.2, wet=0.1))


@sfx('ui', 'Soft pop (smaller, lower, for secondary captions)', rel_db=-17)
def pop_soft(seed=31):
    return pop(seed, 420.0, 0.1, 0.4)


@sfx('ui', 'Cork/bottle pop (comic "plop")', rel_db=-13)
def cork_pop(seed=32):
    d = 0.18
    n = int(d * SR)
    t = np.arange(n) / SR
    fe = 250 + 900 * np.exp(-t / 0.02)
    x = np.sin(np.cumsum(2 * np.pi * fe / SR)) * np.exp(-t / 0.05) + 0.3 * ffilt(noise(d, seed)[:n], 700, 4000) * np.exp(-t / 0.006)
    return finish(resonator(x, 700, 1.5) * 0.3 + x, hp=100, peak_db=-2, rev=dict(rt60=0.3, wet=0.14))


@sfx('ui', 'Crisp UI tick / click', rel_db=-17, aliases=('tick', 'click'))
def ui_tick(seed=33, f=3400.0):
    d = 0.05
    t = tt(d)
    x = np.sin(2 * np.pi * f * t) * np.exp(-t / 0.004) + 0.5 * ffilt(noise(d, seed)[:len(t)], 2500, 9000) * np.exp(-t / 0.002)
    return finish(x, hp=800, peak_db=-3, fade_out=0.008)


@sfx('ui', 'Keyboard/typewriter key clack', rel_db=-15, aliases=('keyclack',))
def key_clack(seed=34):
    d = 0.09
    t = tt(d)
    x = ffilt(noise(d, seed)[:len(t)], 1200, 7000) * np.exp(-t / 0.006) + 0.5 * modal(d, [(2100, 1, 0.01), (3700, 0.5, 0.008)])
    x += 0.4 * np.sin(2 * np.pi * 180 * t) * np.exp(-t / 0.02)
    return finish(x, hp=100, peak_db=-2, rev=dict(rt60=0.2, wet=0.08))


@sfx('ui', 'Confirm chime: two quick rising notes (success / unlock)', rel_db=-13, aliases=('ui_confirm',))
def ui_confirm(seed=35, m=79):
    a = I.glock(m, 0.12)
    b = I.glock(m + 7, 0.3)
    out = np.zeros(int(1.2 * SR))
    place(out, a, 0.0, 0.8)
    place(out, b, 0.09)
    return finish(out, hp=300, peak_db=-2, rev=dict(rt60=0.5, wet=0.18), fade_out=0.1)


@sfx('ui', 'Error buzz / wrong answer (two low square-ish tones)', rel_db=-12, aliases=('ui_error',))
def ui_error(seed=36):
    out = np.zeros(int(0.5 * SR))
    for k, f in enumerate((200.0, 150.0)):
        d = 0.18
        t = tt(d)
        x = ffilt(np.sign(np.sin(2 * np.pi * f * t)) + 0.5 * np.sign(np.sin(2 * np.pi * f * 1.5 * t)), None, 2500) * np.clip(t / 0.004, 0, 1) * np.clip((d - t) / 0.02, 0, 1)
        i = int(k * 0.2 * SR)
        out[i:i + len(x)] += x
    return finish(out, hp=80, peak_db=-2, sat=0.2)


@sfx('ui', 'Single bright ding / ping (bell tone) - emphasis word, correct answer', rel_db=-14, aliases=('ding', 'ping'))
def ding(seed=37, m=88, d=0.9):
    x = I.bell(m, d * 0.5, 0.5, seed)[:int(d * SR)] * 0.5 + I.glock(m, d * 0.5)[:int(d * SR)] * 0.7
    return finish(x, hp=400, peak_db=-2, rev=dict(rt60=0.6, wet=0.2), fade_out=0.12)


@sfx('ui', 'Cash-register ka-ching (bell + drawer thunk + coin shimmer)', rel_db=-10, aliases=('kaching',))
def ka_ching(seed=38):
    d = 1.3
    n = int(d * SR)
    out = np.zeros(n)
    t = np.arange(n) / SR
    thunk = ffilt(noise(0.2, seed), 100, 1500) * expdecay(0.2, 0.03) + I.kick(80.0, 0.2, 0.5, seed) * 0.5
    out[:len(thunk)] += thunk * 0.9
    k = int(0.07 * SR)
    for m, dd, g in ((96, 0.5, 1.0), (103, 0.8, 0.8)):
        b = I.bell(m, dd, 1.4, seed + m)[:int(1.0 * SR)]
        out[k:k + len(b)] += b * g * 0.55
        k += int(0.09 * SR)
    r = rng(seed)
    for j in range(7):
        i = int((0.28 + r.random() * 0.45) * SR)
        c = modal(0.25, [(3000 + 800 * r.random(), 1, 0.05), (4600 + 900 * r.random(), 0.6, 0.04)]) * 0.35
        out[i:i + len(c)] += c
    return finish(out, hp=70, peak_db=-1.5, rev=dict(rt60=0.5, wet=0.15), fade_out=0.15)


@sfx('ui', 'Camera shutter click + flash charge blip', rel_db=-11, aliases=('camera',))
def camera_shutter(seed=39):
    d = 0.3
    n = int(d * SR)
    t = np.arange(n) / SR
    x = np.zeros(n)
    for t0, g in ((0.0, 1.0), (0.055, 0.7)):
        i = int(t0 * SR)
        c = ffilt(noise(0.05, seed + i)[:int(0.05 * SR)], 1200, 8000) * expdecay(0.05, 0.006) + 0.5 * modal(0.05, [(2200, 1, 0.008), (900, 0.6, 0.012)])
        x[i:i + len(c)] += c * g
    return finish(x, hp=300, peak_db=-2, rev=dict(rt60=0.25, wet=0.1))


@sfx('ui', 'Video-game coin / pickup (square arpeggio)', rel_db=-14, aliases=('coin',))
def coin(seed=40, f=988.0):
    d = 0.3
    t = tt(d)
    f_ = np.where(t < 0.07, f, f * 1.5)
    x = np.sign(np.sin(np.cumsum(2 * np.pi * f_ / SR))) * 0.5 + np.sin(np.cumsum(2 * np.pi * f_ * 2 / SR)) * 0.2
    e = np.where(t < 0.07, np.exp(-t / 0.2), np.exp(-(t - 0.07) / 0.09))
    return finish(ffilt(x * e, None, 8000), hp=300, peak_db=-2, rev=dict(rt60=0.3, wet=0.1), fade_out=0.05)


@sfx('ui', 'Power-up / level-up rising arpeggio', rel_db=-13)
def power_up(seed=41):
    out = np.zeros(int(0.9 * SR))
    for k, m in enumerate((60, 64, 67, 72, 76, 79)):
        x = I.synth_lead_chip(m + 12, 0.07, seed, 0.5)
        i = int(k * 0.06 * SR)
        out[i:i + len(x)] += x
    return finish(out, hp=200, peak_db=-2, rev=dict(rt60=0.4, wet=0.15))


@sfx('ui', 'Notification blip (two soft sine pings)', rel_db=-15)
def notification(seed=42):
    out = np.zeros(int(0.6 * SR))
    for k, m in enumerate((86, 91)):
        x = I.glock(m, 0.12)[:int(0.35 * SR)]
        i = int(k * 0.11 * SR)
        out[i:i + len(x)] += x
    return finish(out, hp=400, peak_db=-2, rev=dict(rt60=0.4, wet=0.15), fade_out=0.1)


@sfx('ui', 'Bloop (soft low blip, comedic emphasis)', rel_db=-14)
def bloop(seed=43, f=300.0):
    d = 0.2
    t = tt(d)
    x = np.sin(np.cumsum(2 * np.pi * (f * (1 + 2.2 * (1 - np.exp(-t / 0.03)))) / SR)) * np.exp(-t / 0.07)
    return finish(x, hp=100, peak_db=-2, fade_out=0.02, rev=dict(rt60=0.2, wet=0.08))


@sfx('ui', 'Sparkle / magic glitter sweep (twinkling bells)', rel_db=-14, aliases=('sparkle',))
def sparkle(seed=44, d=1.2):
    n = int(d * SR)
    out = np.zeros(n)
    r = rng(seed)
    for k in range(14):
        t0 = k * d * 0.5 / 14 + r.random() * 0.03
        m = 84 + int(r.choice([0, 2, 4, 7, 9, 12, 14, 16]))
        x = I.glock(m, 0.1)[:int(0.5 * SR)] * (0.4 + 0.6 * r.random())
        i = int(t0 * SR)
        out[i:i + len(x)] += x[:max(0, n - i)]
    return finish(np.stack([out, np.roll(out, 90)]), hp=500, peak_db=-2, rev=dict(rt60=0.7, wet=0.25), fade_out=0.2)


@sfx('ui', 'Glitch stutter burst (digital stuttering noise)', rel_db=-13, aliases=('glitch',))
def glitch(seed=45, d=0.4):
    n = int(d * SR)
    r = rng(seed)
    out = np.zeros(n)
    i = 0
    while i < n:
        L = int((0.008 + 0.03 * r.random()) * SR)
        f = 200 + 4000 * r.random()
        seg = np.sign(np.sin(2 * np.pi * f * np.arange(L) / SR)) * (0.3 + 0.7 * r.random())
        if r.random() < 0.4:
            seg = r.standard_normal(L) * 0.5
        out[i:i + L] += seg[:max(0, n - i)]
        i += L + int(r.random() * 0.02 * SR)
    out = dsp.bitcrush(out / np.max(np.abs(out)), 6, 3)
    return finish(ffilt(out, 200, 9000), hp=200, peak_db=-2, fade_out=0.02)


# =============================================================== cartoon / comedy
@sfx('cartoon', 'Boing spring: wobbling downward-then-up FM spring', rel_db=-11, aliases=('boing',))
def boing(seed=50, d=0.7, f=360.0):
    n = int(d * SR)
    t = np.arange(n) / SR
    wob = 1 + 0.55 * np.cos(2 * np.pi * (7 - 3 * t / d) * t) * np.exp(-t / 0.25)
    fe = f * wob * (1 + 0.8 * np.exp(-t / 0.4))
    ph = np.cumsum(2 * np.pi * fe / SR)
    x = np.sin(ph + 1.2 * np.sin(ph * 2)) * np.exp(-t / 0.28)
    x += 0.3 * np.sin(2 * ph) * np.exp(-t / 0.2)
    return finish(x, hp=80, peak_db=-1.5, fade_out=0.08, rev=dict(rt60=0.3, wet=0.1))


@sfx('cartoon', 'Slide whistle up', rel_db=-14, aliases=('whistle_up',))
def slide_up(seed=51, d=0.55, f0=400.0, f1=2000.0):
    x = I.slide_whistle(d, f0, f1, seed)
    return finish(x, hp=200, peak_db=-2, rev=dict(rt60=0.3, wet=0.1))


@sfx('cartoon', 'Slide whistle down (fall / fail)', rel_db=-14, aliases=('whistle_down',))
def slide_down(seed=52, d=0.9, f0=2000.0, f1=250.0):
    x = I.slide_whistle(d, f0, f1, seed)
    return finish(x, hp=150, peak_db=-2, rev=dict(rt60=0.3, wet=0.1))


@sfx('cartoon', 'Sad trombone "wah wah wah waaah" (fail stinger)', rel_db=-12, aliases=('sad_trombone', 'fail'))
def sad_trombone(seed=53):
    out = np.zeros(int(2.9 * SR))
    notes = [(0.0, 58, 0.45), (0.55, 57, 0.45), (1.1, 56, 0.45), (1.65, 55, 0.9)]
    for k, (t0, m, dd) in enumerate(notes):
        n = int((dd + 0.06) * SR)
        t = np.arange(n) / SR
        vib = 1 + (0.012 * np.sin(2 * np.pi * 6 * t) * np.clip((t - 0.2) / 0.3, 0, 1) if k == 3 else 0)
        f = float(dsp.mtof(m)) * (1 - 0.0 * t) * (1 - 0.06 * np.clip((t - dd * 0.55) / (dd * 0.45), 0, 1) if k == 3 else 1)
        ph = np.cumsum(2 * np.pi * f * vib / SR) if np.ndim(f) else 2 * np.pi * f * t
        cut = 500 + 1800 * np.sin(np.pi * np.clip(t / dd, 0, 1)) ** 1.5
        x = sum(np.sin(h * ph) / h ** 0.8 / np.sqrt(1 + (h * float(dsp.mtof(m)) / cut) ** 4) for h in range(1, 18))
        x *= np.clip(t / 0.03, 0, 1) * np.clip((dd + 0.06 - t) / 0.06, 0, 1)
        i = int(t0 * SR)
        out[i:i + n] += x
    return finish(out, hp=70, peak_db=-2, rev=dict(rt60=0.5, wet=0.15), fade_out=0.1)


@sfx('cartoon', 'Triumphant 3-note brass sting (win)', rel_db=-12, aliases=('win',))
def win_sting(seed=54):
    out = np.zeros(int(2.0 * SR))
    for k, (t0, m, dd) in enumerate(((0.0, 67, 0.14), (0.15, 72, 0.14), (0.3, 76, 0.9))):
        x = I.brass(m, dd, seed + k, 1.2) + 0.5 * I.brass(m + 7, dd, seed + k + 3, 1.2)
        place(out, x, t0)
    place(out, I.cymbal(1.2, seed), 0.3, 0.5)
    return finish(out, hp=100, peak_db=-2, rev=dict(rt60=0.7, wet=0.2), fade_out=0.2)


@sfx('cartoon', 'Record scratch (vinyl stop, comedic freeze)', rel_db=-10, aliases=('record_scratch',))
def record_scratch(seed=55, d=0.6):
    n = int(d * SR)
    t = np.arange(n) / SR
    r = rng(seed)
    base = ffilt(noise(d, seed)[:n], 300, 5500)
    # jittery rate modulation = vinyl drag back and forth
    rate = 1 + 1.2 * np.sin(2 * np.pi * (3.2 + 4 * t) * t) * np.exp(-t / 0.35)
    rate = np.clip(rate, -2.5, 3)
    pos = np.cumsum(rate) / SR
    saw = np.sign(np.sin(2 * np.pi * 90 * pos)) * 0.4 + np.sin(2 * np.pi * 520 * pos) * 0.4 + ffilt(base, 600, 3500) * 0.5
    x = saw * np.abs(np.tanh(rate * 1.5)) ** 0.5 * np.exp(-t / 0.4)
    x += 0.2 * ffilt(noise(d, seed + 1)[:n], 3000, 9000) * np.exp(-t / 0.15)
    return finish(np.tanh(1.6 * x), hp=200, peak_db=-1.5, fade_out=0.05)


@sfx('cartoon', 'Tape stop / power-down (pitch plummet)', rel_db=-12, aliases=('tape_stop',))
def tape_stop(seed=56, d=0.9):
    n = int(d * SR)
    t = np.arange(n) / SR
    rate = np.clip(1 - t / d, 0.001, 1) ** 1.6
    pos = np.cumsum(rate) / SR
    x = sum(np.sin(2 * np.pi * f * pos) * a for f, a in ((220, 1.0), (330, 0.6), (440, 0.4), (880, 0.2)))
    x += 0.3 * ffilt(noise(d, seed)[:n], 500, 4000) * rate
    return finish(x * rate ** 0.5, hp=40, peak_db=-2, fade_out=0.02)


@sfx('cartoon', 'Cartoon zip / zoom (fast rising pitch sweep)', rel_db=-13, aliases=('zip',))
def zip_up(seed=57, d=0.25):
    x = tone_sweep(d, 300, 3500, 2.0, ((1, 1), (2, 0.4), (3, 0.2))) * env_ar(d, 0.01, 0.8, 1.5, 3)
    x += 0.25 * ffilt(noise(d, seed)[:len(x)], 2000, 9000) * env_ar(d, 0.01, 0.8)
    return finish(x, hp=200, peak_db=-2, rev=dict(rt60=0.2, wet=0.1))


@sfx('cartoon', 'Squeak (rubber toy / squeaky shoe)', rel_db=-13, aliases=('squeak',))
def squeak(seed=58, f=1500.0):
    d = 0.16
    t = tt(d)
    fe = f * (1 + 0.5 * np.sin(np.pi * t / d) + 0.1 * np.sin(2 * np.pi * 40 * t))
    x = np.sin(np.cumsum(2 * np.pi * fe / SR)) + 0.5 * np.sin(np.cumsum(2 * np.pi * fe * 2 / SR))
    return finish(x * np.sin(np.pi * t / d) ** 0.5, hp=400, peak_db=-2, fade_out=0.02)


@sfx('cartoon', 'Splat / wet slap (food, mud, tomato)', rel_db=-10, aliases=('splat',))
def splat(seed=59, d=0.45):
    n = int(d * SR)
    t = np.arange(n) / SR
    x = ffilt(noise(d, seed)[:n], 120, 2500) * np.exp(-t / 0.05)
    x += np.sin(np.cumsum(2 * np.pi * (220 * np.exp(-t / 0.06) + 60) / SR)) * np.exp(-t / 0.07)
    x += 0.5 * ffilt(noise(d, seed + 1)[:n], 1500, 7000) * np.exp(-t / 0.01) * (1 + 0.8 * np.sin(2 * np.pi * 90 * t))
    return finish(np.tanh(1.4 * x), hp=60, peak_db=-1.5, rev=dict(rt60=0.3, wet=0.1))


@sfx('cartoon', 'Honk (clown horn / car honk), short', rel_db=-11, aliases=('honk',))
def honk(seed=60, f=330.0, d=0.35):
    t = tt(d)
    x = sum(np.sign(np.sin(2 * np.pi * f * h * t)) / h ** 0.5 * 0.5 for h in (1, 1.5))
    x = resonator(ffilt(x, None, 3500), 900, 1.3) * 0.5 + ffilt(x, None, 3500) * 0.5
    return finish(x * np.clip(t / 0.01, 0, 1) * np.clip((d - t) / 0.03, 0, 1), hp=120, peak_db=-2, sat=0.2)


@sfx('cartoon', 'Drumroll (snare roll, 1.2 s)', rel_db=-13)
def drumroll(seed=61, d=1.2):
    return snare_roll(seed, d)


@sfx('cartoon', 'Rimshot ba-dum-tss comedic sting', rel_db=-10, aliases=('badum',))
def rimshot_sting(seed=62):
    out = np.zeros(int(1.6 * SR))
    place(out, I.tom(150.0, 0.25, seed), 0.0, 0.9)
    place(out, I.snare(0.2, seed + 1, 200.0), 0.17, 0.9)
    place(out, I.cymbal(0.9, seed + 2), 0.42, 0.8)
    place(out, I.snare(0.2, seed + 3), 0.42, 0.7)
    return finish(out, hp=60, peak_db=-1.5, rev=dict(rt60=0.4, wet=0.15), fade_out=0.15)


@sfx('cartoon', 'Wah-wah muted trombone flutter (sneaky/awkward)', rel_db=-13)
def wah(seed=63, m=52):
    n = int(1.0 * SR)
    t = np.arange(n) / SR
    f = float(dsp.mtof(m))
    ph = 2 * np.pi * f * t
    cut = 400 + 1400 * (0.5 + 0.5 * np.sin(2 * np.pi * 3 * t - 1.5))
    x = sum(np.sin(h * ph) / h ** 0.8 / np.sqrt(1 + (h * f / cut) ** 4) for h in range(1, 22))
    return finish(x * adsr_(n), hp=60, peak_db=-2, rev=dict(rt60=0.4, wet=0.12))


def adsr_(n):
    t = np.arange(n) / SR
    return np.clip(t / 0.03, 0, 1) * np.clip((n / SR - t) / 0.15, 0, 1)


@sfx('cartoon', 'Cartoon gulp (comic swallow)', rel_db=-13, aliases=('gulp',))
def gulp(seed=64):
    d = 0.35
    n = int(d * SR)
    t = np.arange(n) / SR
    fe = 380 * np.exp(-t / 0.12) + 90
    x = np.sin(np.cumsum(2 * np.pi * fe / SR)) * np.exp(-t / 0.15) * (0.6 + 0.4 * np.sin(2 * np.pi * 18 * t))
    x += 0.2 * ffilt(noise(d, seed)[:n], 400, 2500) * np.exp(-t / 0.05)
    return finish(x, hp=60, peak_db=-2, fade_out=0.03)


@sfx('cartoon', 'Cartoon "sneaky" pizzicato tiptoe (three plucks)', rel_db=-14)
def tiptoe(seed=65):
    out = np.zeros(int(1.0 * SR))
    for k, (t0, m) in enumerate(((0.0, 55), (0.26, 58), (0.52, 62))):
        x = I.pizzicato(m + 12, 0.12, seed + k)
        out[int(t0 * SR):int(t0 * SR) + len(x)] += x
    return finish(out, hp=150, peak_db=-2, rev=dict(rt60=0.4, wet=0.15))
