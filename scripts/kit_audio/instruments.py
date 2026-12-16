"""kit_audio.instruments - synthesized instrument voices (numpy only).

Every function returns a mono float array (peak roughly <= 1) of length ~ (d + release tail), starting exactly at the
note onset (sample 0 == onset).  All are deterministic: randomness only through the `seed` argument.
Naming: pitched voices take a MIDI note number `m` (float ok), drums take no pitch (or a tuning argument).
"""
from __future__ import annotations

import numpy as np

from .dsp import (SR, adsr, expdecay, fade, ffilt, ffilt_curve, glide_osc, mtof, noise, resonator, rng, softclip, tt,
                  sweep_filter)


def _hp_click(n, seed, amp=0.15, tau=0.0015):
    t = np.arange(n) / SR
    return noise(n / SR, seed)[:n] * np.exp(-t / tau) * amp


# ------------------------------------------------------------------------------ plucked / struck pitched
def pluck(m, d=0.3, bright=1.0, tau=0.22, seed=1, inharm=0.0004):
    """Steel/nylon-ish pluck: additive partials, higher partials decay faster, pitch scoop on attack, finger noise."""
    f = float(mtof(m))
    n = int((d + 0.25) * SR)
    t = np.arange(n) / SR
    out = np.zeros(n)
    kmax = int(min(24, 0.45 * SR / f))
    for k in range(1, kmax + 1):
        fk = f * k * np.sqrt(1 + inharm * k * k)
        amp = (1.0 / k ** (1.1 / bright if bright > 0 else 1.1))
        tk = tau / (1 + 0.9 * (k - 1) * bright ** 0.5)
        ph = 2 * np.pi * fk * t + 0.0
        out += amp * np.sin(ph) * np.exp(-t / tk)
    out += _hp_click(n, seed, 0.12 * bright)
    out *= np.clip(t / 0.0007, 0, 1)
    return fade(out, 0, 0.04)


def pizzicato(m, d=0.2, seed=2):
    """Short bowed-string pizz: bright and quick, woody body resonance."""
    x = pluck(m, d, bright=1.6, tau=0.09, seed=seed, inharm=0.0002)
    x = x + 0.6 * resonator(x, 420 + 40 * (seed % 5), 4.0) + 0.0
    return fade(x / np.max(np.abs(x)), 0, 0.03)


def ukulele(m, d=0.35, seed=3):
    x = pluck(m, d, bright=0.9, tau=0.16, seed=seed)
    x = x + 0.4 * resonator(x, 680, 3.0)
    return fade(x / np.max(np.abs(x)), 0, 0.05)


def banjo(m, d=0.3, seed=4):
    x = pluck(m, d, bright=1.9, tau=0.12, seed=seed, inharm=0.0009)
    x = ffilt_curve(x, [100, 500, 1500, 3500, 8000], [-6, 0, 4, 6, 0])
    return fade(x / np.max(np.abs(x)), 0, 0.04)


def marimba(m, d=0.3, seed=5, hard=0.5):
    f = float(mtof(m))
    n = int((d + 0.5) * SR)
    t = np.arange(n) / SR
    tau = 0.55 * (220 / f) ** 0.35
    out = np.sin(2 * np.pi * f * t) * np.exp(-t / tau)
    out += 0.32 * np.sin(2 * np.pi * 3.97 * f * t) * np.exp(-t / (tau * 0.16)) * (0.5 + hard)
    out += 0.08 * np.sin(2 * np.pi * 9.2 * f * t) * np.exp(-t / 0.02) * hard
    out += _hp_click(n, seed, 0.1 * hard, 0.002)
    out *= np.clip(t / 0.0008, 0, 1)
    return fade(out, 0, 0.06)


def xylophone(m, d=0.2, seed=6):
    f = float(mtof(m))
    n = int((d + 0.2) * SR)
    t = np.arange(n) / SR
    out = np.sin(2 * np.pi * f * t) * np.exp(-t / 0.12) + 0.5 * np.sin(2 * np.pi * 3.0 * f * t) * np.exp(-t / 0.04)
    out += 0.2 * np.sin(2 * np.pi * 6.0 * f * t) * np.exp(-t / 0.02) + _hp_click(n, seed, 0.2, 0.002)
    return fade(out * np.clip(t / 0.0005, 0, 1), 0, 0.04)


def vibes(m, d=0.6, seed=7, trem=5.0):
    f = float(mtof(m))
    n = int((d + 1.0) * SR)
    t = np.arange(n) / SR
    am = 1 - 0.25 * (1 - np.cos(2 * np.pi * trem * t)) / 2
    out = np.sin(2 * np.pi * f * t) * np.exp(-t / 1.1) + 0.25 * np.sin(2 * np.pi * 4.0 * f * t) * np.exp(-t / 0.25) + \
        0.08 * np.sin(2 * np.pi * 10.0 * f * t) * np.exp(-t / 0.06)
    out = out * am + _hp_click(n, seed, 0.06, 0.002)
    return fade(out * np.clip(t / 0.001, 0, 1), 0, 0.2)


def glock(m, d=0.5, seed=8):
    """Glockenspiel / music box bell."""
    f = float(mtof(m))
    n = int((d + 0.9) * SR)
    t = np.arange(n) / SR
    out = np.zeros(n)
    for r, a, tau in ((1.0, 1.0, 0.7), (2.76, 0.45, 0.35), (5.4, 0.3, 0.16), (8.93, 0.15, 0.08)):
        if f * r < 16000:
            out += a * np.sin(2 * np.pi * f * r * t) * np.exp(-t / tau)
    out += _hp_click(n, seed, 0.05, 0.001)
    return fade(out * np.clip(t / 0.0005, 0, 1), 0, 0.2)


def kalimba(m, d=0.4, seed=9):
    f = float(mtof(m))
    n = int((d + 0.6) * SR)
    t = np.arange(n) / SR
    out = np.sin(2 * np.pi * f * t) * np.exp(-t / 0.45) + 0.35 * np.sin(2 * np.pi * 5.4 * f * t) * np.exp(-t / 0.05)
    out += 0.1 * np.sin(2 * np.pi * 2.0 * f * t) * np.exp(-t / 0.2) + _hp_click(n, seed, 0.12, 0.002)
    return fade(out * np.clip(t / 0.0007, 0, 1), 0, 0.1)


def bell(m, d=1.2, bright=1.0, seed=10):
    """Church/ship-style bell with inharmonic partials."""
    f = float(mtof(m))
    n = int((d + 1.5) * SR)
    t = np.arange(n) / SR
    out = np.zeros(n)
    for r, a, tau in ((0.5, 0.6, 2.0), (1.0, 1.0, 1.6), (1.19, 0.7, 1.2), (1.56, 0.5, 0.9), (2.0, 0.6, 0.8), (2.51, 0.35 * bright, 0.5),
                      (2.66, 0.3 * bright, 0.4), (3.3, 0.2 * bright, 0.3), (4.2, 0.12 * bright, 0.2)):
        out += a * np.sin(2 * np.pi * f * r * t) * np.exp(-t / tau)
    out += _hp_click(n, seed, 0.15 * bright, 0.003)
    return fade(out / np.max(np.abs(out)), 0, 0.3)


def epiano(m, d=0.5, seed=11, bright=1.0):
    """FM Rhodes-ish: carrier 1, modulator 1 (tine decays fast) + bell partial."""
    f = float(mtof(m))
    n = int((d + 0.6) * SR)
    t = np.arange(n) / SR
    idx = (1.5 * bright) * np.exp(-t / 0.35) + 0.15
    mod = np.sin(2 * np.pi * f * t) * idx
    out = np.sin(2 * np.pi * f * t + mod) * np.exp(-t / 1.2)
    out += 0.12 * bright * np.sin(2 * np.pi * f * 14 * t) * np.exp(-t / 0.03)
    out *= np.clip(t / 0.003, 0, 1)
    return fade(out, 0, 0.25)


def organ(m, d=0.5, seed=12):
    f = float(mtof(m))
    n = int((d + 0.1) * SR)
    t = np.arange(n) / SR
    out = sum(a * np.sin(2 * np.pi * f * k * t) for k, a in ((1, 1), (2, 0.6), (3, 0.4), (4, 0.25), (6, 0.15)))
    return fade(out * adsr(n, 0.01, 0.05, 0.8, 0.08), 0, 0.03) * 0.5


def pad(m, d=2.0, seed=13, detune=0.12, cutoff=1400.0, att=0.5, rel=0.8, voices=5):
    """Detuned-saw pad, low-passed, slow attack. Heavy: use sparingly."""
    f = float(mtof(m))
    n = int((d + rel) * SR)
    t = np.arange(n) / SR
    out = np.zeros(n)
    r = rng(seed)
    for v in range(voices):
        fv = f * 2 ** ((v - (voices - 1) / 2) * detune / 12)
        ph = r.random() * 2 * np.pi
        for k in range(1, int(min(20, cutoff * 3 / fv)) + 1):
            out += np.sin(2 * np.pi * fv * k * t + ph * k) / k / np.sqrt(1 + (k * fv / cutoff) ** 4)
    return out / voices * adsr(n, att, 0.3, 0.8, rel)


def strings_sustain(m, d=1.0, seed=14, vib=5.2, vib_depth=0.2, att=0.12, rel=0.25, bright=1.0):
    """Section-strings imitation: detuned saws with vibrato and band-limited brightness (for tension / triumphant beds)."""
    f = float(mtof(m))
    n = int((d + rel) * SR)
    t = np.arange(n) / SR
    v = 1 + vib_depth / 100 * np.sin(2 * np.pi * vib * t) * np.clip(t / 0.4, 0, 1)
    out = np.zeros(n)
    r = rng(seed)
    for det in (-0.08, 0.0, 0.09):
        fv = f * 2 ** (det / 12)
        ph = np.cumsum(2 * np.pi * fv * v / SR) + r.random() * 6
        for k in range(1, int(min(28, 7000 / fv)) + 1):
            out += np.sin(k * ph) / k ** 1.0 / np.sqrt(1 + (k * fv / (2200 * bright)) ** 4)
    return out / 3 * adsr(n, att, 0.1, 0.9, rel)


# ------------------------------------------------------------------------------ bass / brass / winds
def bass_synth(m, d=0.3, seed=15, cutoff=420.0, sub=0.8, punch=1.0, drive=1.5):
    """Round synth bass: sine sub + filtered saw with a quick filter-envelope 'pluck', soft saturation."""
    f = float(mtof(m))
    n = int((d + 0.08) * SR)
    t = np.arange(n) / SR
    ph = 2 * np.pi * f * t
    sub_ = np.sin(ph) * sub
    saw = np.zeros(n)
    for k in range(1, int(min(40, 5000 / f)) + 1):
        env_c = cutoff * (1 + 3.0 * punch * np.exp(-t / 0.06))
        saw += np.sin(k * ph) / k / np.sqrt(1 + (k * f / env_c) ** 4)
    out = softclip(sub_ + 0.6 * saw, drive)
    return fade(out * adsr(n, 0.004, 0.08, 0.7, 0.06), 0, 0.01) * 0.7


def sub_bass(m, d=0.5, seed=16, harm=0.25):
    """Pure low synth bass (sine + a touch of 2nd/3rd) for suspense/trailer beds; length-gated with soft edges."""
    f = float(mtof(m))
    n = int((d + 0.05) * SR)
    t = np.arange(n) / SR
    out = np.sin(2 * np.pi * f * t) + harm * np.sin(4 * np.pi * f * t) + harm * 0.5 * np.sin(6 * np.pi * f * t)
    if f > 55:   # add the sub-octave (references carry ~-9 dB of their energy in 31-63 Hz)
        out += 0.75 * np.sin(np.pi * f * t)
    return softclip(out, 1.2) * adsr(n, 0.012, 0.08, 0.85, 0.05) * 0.8


def tuba(m, d=0.25, seed=17, bright=1.0):
    """Sousaphone/tuba: low-passed saw with a sagging filter, breath-noise attack and a slight pitch scoop."""
    f = float(mtof(m))
    n = int((d + 0.07) * SR)
    t = np.arange(n) / SR
    fc = f * (1 + 0.012 * np.exp(-t / 0.03) * -1)  # tiny scoop up into pitch
    ph = np.cumsum(2 * np.pi * fc / SR)
    out = np.zeros(n)
    cut = (380 + 700 * np.exp(-t / 0.09)) * bright
    for k in range(1, int(min(40, 5000 / f)) + 1):
        out += np.sin(k * ph) / k / np.sqrt(1 + (k * f / cut) ** 4)
    out += 0.12 * ffilt(noise(n / SR, seed), 300, 1600) * np.exp(-t / 0.02)
    out = softclip(out, 1.6)
    return fade(out * adsr(n, 0.012, 0.06, 0.8, 0.05), 0, 0.01) * 0.7


def brass(m, d=0.25, seed=18, bright=1.0, mute=False):
    """Trumpet/trombone-ish: saw with swelling filter (attack 'blat'), optional wah mute."""
    f = float(mtof(m))
    n = int((d + 0.08) * SR)
    t = np.arange(n) / SR
    ph = 2 * np.pi * f * t
    cut = f * (3.0 + 5.0 * bright * (1 - np.exp(-t / 0.05)))
    out = np.zeros(n)
    for k in range(1, int(min(36, 9000 / f)) + 1):
        out += np.sin(k * ph) / k ** 0.9 / np.sqrt(1 + (k * f / cut) ** 4)
    out += 0.05 * ffilt(noise(n / SR, seed), 1000, 5000) * np.exp(-t / 0.03)
    if mute:
        out = resonator(out, 1100, 1.5) * 1.5 + 0.2 * out
    return fade(out * adsr(n, 0.02, 0.05, 0.85, 0.06), 0, 0.01) * 0.6


def bassoon(m, d=0.3, seed=19):
    f = float(mtof(m))
    n = int((d + 0.06) * SR)
    t = np.arange(n) / SR
    ph = 2 * np.pi * f * t
    out = sum(np.sin(k * ph) / k ** 0.7 * (0.5 if k % 2 == 0 else 1.0) for k in range(1, 16))
    out = resonator(out, 480, 1.2) + 0.3 * out
    return fade(out * adsr(n, 0.02, 0.05, 0.85, 0.05), 0, 0.01) * 0.35


def flute(m, d=0.4, seed=20, breath=0.3):
    f = float(mtof(m))
    n = int((d + 0.1) * SR)
    t = np.arange(n) / SR
    vib = 1 + 0.004 * np.sin(2 * np.pi * 5 * t) * np.clip(t / 0.3, 0, 1)
    ph = np.cumsum(2 * np.pi * f * vib / SR)
    out = np.sin(ph) + 0.25 * np.sin(2 * ph) + 0.08 * np.sin(3 * ph)
    out += breath * ffilt(noise(n / SR, seed), 2000, 7000) * 0.15
    return fade(out * adsr(n, 0.04, 0.06, 0.8, 0.08), 0, 0.02) * 0.6


def slide_whistle(d=0.5, f0=500.0, f1=1800.0, seed=21):
    n = int(d * SR)
    t = np.arange(n) / SR
    fc = f0 * (f1 / f0) ** (t / d) * (1 + 0.012 * np.sin(2 * np.pi * 7 * t))
    out = glide_osc(fc, harmonics=[(1, 1.0), (2, 0.1)]) + 0.04 * ffilt(noise(d, seed), 2000, 8000)
    return fade(out * adsr(n, 0.02, 0.05, 0.9, 0.05), 0, 0.01) * 0.6


def kazoo_like(m, d=0.25, seed=22):
    f = float(mtof(m))
    n = int((d + 0.05) * SR)
    t = np.arange(n) / SR
    ph = 2 * np.pi * f * t
    out = sum(np.sin(k * ph) / k ** 0.5 for k in range(1, 20))
    out = softclip(resonator(out, 1500, 1.0) * 0.7 + out * 0.3, 1.5)
    out *= 1 + 0.5 * np.sin(2 * np.pi * 220 * t) * 0  # (buzz via saturation)
    return fade(out * adsr(n, 0.01, 0.04, 0.85, 0.04), 0, 0.01) * 0.3


def synth_lead_chip(m, d=0.2, seed=23, duty=0.25):
    f = float(mtof(m))
    n = int((d + 0.05) * SR)
    t = np.arange(n) / SR
    ph = (f * t) % 1.0
    out = np.where(ph < duty, 1.0, -1.0)
    out = ffilt(out, hi=6000)
    return fade(out * adsr(n, 0.003, 0.04, 0.7, 0.04), 0, 0.01) * 0.3


# ------------------------------------------------------------------------------ drums & percussion
def kick(f0=50.0, d=0.35, punch=1.0, seed=30, click=0.35):
    t = tt(d)
    fe = f0 + 120 * punch * np.exp(-t / 0.025)
    ph = np.cumsum(2 * np.pi * fe / SR)
    out = np.sin(ph) * np.exp(-t / 0.14)
    out += click * ffilt(noise(d, seed), 1500, 6000) * np.exp(-t / 0.003)
    return fade(softclip(out, 1.3), 0, 0.03)


def soft_kick(f0=55.0, d=0.3, seed=31):
    """Felt/lofi kick: rounder, no click."""
    t = tt(d)
    fe = f0 + 60 * np.exp(-t / 0.03)
    out = np.sin(np.cumsum(2 * np.pi * fe / SR)) * np.exp(-t / 0.12)
    return fade(out, 0, 0.03)


def snare(d=0.25, seed=32, tone=190.0, snap=1.0, bright=1.0):
    t = tt(d)
    body = np.sin(np.cumsum(2 * np.pi * (tone * (1 + 0.5 * np.exp(-t / 0.012))) / SR)) * np.exp(-t / 0.06)
    nz = ffilt(noise(d, seed), 1500 / bright, 9000) * np.exp(-t / 0.09) * snap
    return fade((0.7 * body + 0.8 * nz) * np.clip(t / 0.0006, 0, 1), 0, 0.03)


def rimshot(seed=33):
    t = tt(0.12)
    out = np.sin(2 * np.pi * 480 * t) * np.exp(-t / 0.02) + 0.6 * np.sin(2 * np.pi * 1700 * t) * np.exp(-t / 0.01)
    out += ffilt(noise(0.12, seed), 2000, 8000) * np.exp(-t / 0.012) * 0.6
    return fade(out, 0, 0.02)


def clap(seed=34, d=0.25, spread=0.011):
    t = tt(d)
    x = np.zeros(len(t))
    for i, o in enumerate((0, spread, spread * 2.1, spread * 3.2)):
        k = int(o * SR)
        seg = ffilt(noise(d, seed + i), 800, 6500) * np.exp(-np.maximum(t - o, 0) / (0.008 if i < 3 else 0.09))
        x[k:] += seg[:len(t) - k]
    return fade(resonator(x, 1300, 0.7) * 0.4 + x * 0.6, 0, 0.03)


def hat(d=0.06, seed=35, open_=False, bright=1.0):
    dd = 0.35 if open_ else d
    t = tt(dd)
    x = np.zeros(len(t))
    for f in (3260, 4430, 6120, 7790, 9340, 10900):
        x += np.sign(np.sin(2 * np.pi * f * t + f))
    x = ffilt(x + 2 * noise(dd, seed), 6500 / bright, None)
    return fade(x * np.exp(-t / (0.12 if open_ else 0.018)) * np.clip(t / 0.0004, 0, 1), 0, 0.01) * 0.25


def shaker(d=0.1, seed=36, soft=1.0):
    t = tt(d)
    x = ffilt(noise(d, seed), 4500, 12000)
    return fade(x * np.clip(t / (0.012 * soft), 0, 1) * np.exp(-t / (0.035 * soft)), 0, 0.01) * 0.6


def tambourine(seed=37):
    t = tt(0.3)
    x = ffilt(noise(0.3, seed), 5000, None) * np.exp(-t / 0.06)
    for f in (2300, 3300, 4700):
        x += 0.3 * np.sin(2 * np.pi * f * t) * np.exp(-t / 0.03)
    return fade(x, 0, 0.05) * 0.4


def woodblock(f=900.0, seed=38):
    t = tt(0.18)
    out = np.sin(2 * np.pi * f * t) * np.exp(-t / 0.02) + 0.4 * np.sin(2 * np.pi * f * 1.5 * t) * np.exp(-t / 0.012)
    out += ffilt(noise(0.18, seed), 1000, 4500) * np.exp(-t / 0.004) * 0.5
    return fade(out, 0, 0.03)


def clave(seed=39):
    t = tt(0.14)
    return fade((np.sin(2 * np.pi * 2500 * t) + 0.5 * np.sin(2 * np.pi * 3300 * t)) * np.exp(-t / 0.02), 0, 0.02)


def cowbell(seed=40):
    t = tt(0.4)
    x = np.sign(np.sin(2 * np.pi * 562 * t)) + np.sign(np.sin(2 * np.pi * 845 * t))
    x = resonator(x, 780, 2.5) * 0.8 + 0.2 * x
    return fade(ffilt(x, 400, 5000) * (0.5 * np.exp(-t / 0.02) + 0.5 * np.exp(-t / 0.15)), 0, 0.05) * 0.4


def tom(f=120.0, d=0.35, seed=41):
    t = tt(d)
    out = np.sin(np.cumsum(2 * np.pi * f * (1 + 0.4 * np.exp(-t / 0.04)) / SR)) * np.exp(-t / 0.16)
    out += 0.3 * ffilt(noise(d, seed), 800, 4000) * np.exp(-t / 0.006)
    return fade(out, 0, 0.03)


def conga(f=250.0, seed=42, slap=False):
    t = tt(0.3)
    out = np.sin(np.cumsum(2 * np.pi * f * (1 + 0.15 * np.exp(-t / 0.02)) / SR)) * np.exp(-t / (0.05 if slap else 0.12))
    out += 0.5 * ffilt(noise(0.3, seed), 1000, 5000) * np.exp(-t / (0.02 if slap else 0.006))
    return fade(out, 0, 0.04)


def cymbal(d=1.2, seed=43, bright=1.0):
    t = tt(d)
    x = ffilt(noise(d, seed), 3500 / bright, None)
    x = x * (0.6 * np.exp(-t / 0.5) + 0.4 * np.exp(-t / 0.08))
    return fade(x * np.clip(t / 0.001, 0, 1), 0, 0.2) * 0.5


def timpani(f=80.0, d=1.0, seed=44):
    t = tt(d)
    out = np.sin(np.cumsum(2 * np.pi * f * (1 + 0.25 * np.exp(-t / 0.06)) / SR)) * np.exp(-t / 0.5)
    out += 0.4 * np.sin(2 * np.pi * f * 1.5 * t) * np.exp(-t / 0.25)
    out += 0.3 * ffilt(noise(d, seed), 200, 2000) * np.exp(-t / 0.01)
    return fade(out, 0, 0.1)


def finger_snap(seed=45):
    t = tt(0.1)
    x = resonator(ffilt(noise(0.1, seed), 1500, 7000), 2600, 2.0) * np.exp(-t / 0.015)
    return fade(x * np.clip(t / 0.0004, 0, 1), 0, 0.02) * 0.9


def vinyl_crackle(d, seed=46, density=14.0):
    """Sparse clicks + faint hiss, used for lo-fi beds."""
    n = int(d * SR)
    r = rng(seed)
    out = np.zeros(n)
    k = r.poisson(density * d)
    pos = r.integers(0, n - 200, k)
    for p in pos:
        L = int(r.integers(6, 60))
        out[p:p + L] += (r.standard_normal(L) * np.exp(-np.arange(L) / (L / 3))) * r.random() ** 3
    out += 0.01 * ffilt(r.standard_normal(n), 2000, 9000)
    return out * 0.5
