"""Synthesises every sound effect of the 'USSR 1991' Short locally (numpy only, no samples, no voice audio).

python scripts/sfx2.py            -> public/coup/sfx/*.wav  (48 kHz mono 16-bit, each peak-normalised to -1 dBFS;
                                     the mix sets the level of each event, see src/films/coup/sound2.json)

Loops (tick, siren_pulse, tank_rumble) are built from periodic signals / circular filters so they repeat seamlessly.
Fixed seeds: running it twice gives the same files.
"""
import wave
from pathlib import Path
import numpy as np

SR = 48000
OUT = Path(__file__).resolve().parents[1] / 'public/coup/sfx'


# ---------------------------------------------------------------- helpers
def T(d):
    return np.arange(int(d * SR)) / SR


def rng(seed):
    return np.random.default_rng(seed)


def noise(d, seed):
    return rng(seed).standard_normal(int(d * SR))


def fband(x, lo=None, hi=None, slope=0.25):
    """Smooth FFT band-pass (circular, so loops stay seamless). lo/hi in Hz; slope = edge width as a fraction of the edge."""
    X = np.fft.rfft(x)
    f = np.fft.rfftfreq(len(x), 1 / SR)
    g = np.ones_like(f)
    if lo:
        g *= 1 / (1 + (lo * (1 - slope) / np.maximum(f, 1e-3)) ** 6)
    if hi:
        g *= 1 / (1 + (np.maximum(f, 1e-3) / hi) ** 6)
    return np.fft.irfft(X * g, len(x))


def expd(t, tau):
    return np.exp(-t / tau)


def place(buf, x, at):
    i = int(at * SR)
    n = max(0, min(len(x), len(buf) - i))
    if n > 0 and i >= 0:
        buf[i:i + n] += x[:n]


def fade(x, a=0.003, b=0.01):
    x = x.copy()
    na, nb = int(a * SR), int(b * SR)
    if na:
        x[:na] *= np.linspace(0, 1, na)
    if nb:
        x[-nb:] *= np.linspace(1, 0, nb)
    return x


def save(name, x, peak_db=-1.0):
    x = np.asarray(x, float)
    x = x - x.mean() if len(x) > 4 else x
    x = x / (np.abs(x).max() + 1e-9) * 10 ** (peak_db / 20)
    OUT.mkdir(parents=True, exist_ok=True)
    with wave.open(str(OUT / name), 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((np.clip(x, -1, 1) * 32767).astype('<i2').tobytes())
    print(f'  {name:22s} {len(x) / SR:5.2f} s')


# ---------------------------------------------------------------- effects
def phone_ring():
    """Analog bell phone: 0.4 s on / 0.2 s off x2, then a gap. 2.2 s, loops. Bell = clapper hitting two gongs (inharmonic
    partials) at ~25 strikes per second, wrapped in the ring envelope."""
    d = 2.2
    out = np.zeros(int(d * SR))
    t = T(0.4)
    strike = np.zeros(len(t))
    for k in range(int(0.4 * 25)):
        tt = t[: len(t) - int(k / 25 * SR)]
        s = sum(a * np.sin(2 * np.pi * f * tt) for f, a in ((1180, 1.0), (1235, 0.9), (2370, 0.45), (3150, 0.25), (590, 0.3)))
        strike[int(k / 25 * SR):] += s * expd(tt, 0.022) * (1 if k % 2 == 0 else 0.8)
    strike = fade(strike, 0.004, 0.02)
    for st in (0.0, 0.6):
        place(out, strike, st)
    return out


def phone_pickup():
    """Handset lifted: plastic clunk + a short rattle, 0.4 s."""
    out = np.zeros(int(0.4 * SR))
    t = T(0.12)
    place(out, fband(noise(0.12, 5), 300, 3500) * expd(t, 0.02) * 0.8, 0.0)
    place(out, np.sin(2 * np.pi * 180 * t) * expd(t, 0.03), 0.0)
    place(out, fband(noise(0.08, 6), 800, 5000) * expd(T(0.08), 0.015) * 0.5, 0.16)
    return out


def tick():
    """Dry clock: tick + a duller tock, 1.0 s loop (2 beats)."""
    out = np.zeros(SR)
    for at, f, a in ((0.0, 2600, 1.0), (0.5, 1900, 0.8)):
        t = T(0.05)
        c = fband(noise(0.05, int(at * 10) + 1), 1500, 7000) * expd(t, 0.004)
        p = np.sin(2 * np.pi * f * t) * expd(t, 0.007) * 0.8 + np.sin(2 * np.pi * f * 0.5 * t) * expd(t, 0.012) * 0.4
        place(out, (c + p) * a, at)
    return out


def year_ticks():
    """A fast counter: ~14 ticks, accelerating then settling, with a tiny pitch rise. 1.0 s."""
    out = np.zeros(SR)
    at = 0.0
    for i in range(18):
        f = 2200 + 40 * i
        t = T(0.03)
        place(out, (fband(noise(0.03, 100 + i), 1800, 8000) * 0.7 + np.sin(2 * np.pi * f * t) * 0.7) * expd(t, 0.004), at)
        at += max(0.028, 0.095 - 0.005 * i)
    return fade(out, 0.0, 0.02)


def padlock():
    """Big golden padlock slamming shut on the table: impact thud + metallic clang with long ring-out, 2.6 s."""
    d = 2.6
    t = T(d)
    out = np.zeros(len(t))
    parts = ((520, 1.0, 0.55), (803, 0.8, 0.45), (1180, 0.9, 0.35), (1790, 0.6, 0.28), (2630, 0.5, 0.18), (3910, 0.35, 0.1), (5200, 0.2, 0.06))
    for f, a, tau in parts:
        out += a * np.sin(2 * np.pi * f * (1 + 0.0004 * np.sin(7 * t)) * t) * expd(t, tau)
    # beating pairs make the ring-out shimmer
    out += 0.5 * np.sin(2 * np.pi * 527 * t) * expd(t, 0.7)
    out += fband(noise(d, 11), 1500, 9000) * expd(t, 0.02) * 1.2           # metal-on-metal crack
    out += np.sin(2 * np.pi * (70 + 40 * expd(t, 0.05)) * t) * expd(t, 0.15) * 1.6  # table thud
    # a second, smaller lock "click" 0.12 s later
    t2 = T(0.3)
    place(out, (fband(noise(0.3, 12), 2000, 9000) * expd(t2, 0.01) + np.sin(2 * np.pi * 1450 * t2) * expd(t2, 0.12)) * 0.5, 0.12)
    return fade(out, 0.0005, 0.08)


def chime_flags():
    """Light-up chime for the 15 flags: quick rising bell arpeggio + sparkle shimmer, 2.0 s."""
    d = 2.0
    out = np.zeros(int(d * SR))
    notes = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1568.0, 2093.0]
    for i, f in enumerate(notes):
        t = T(1.2)
        s = (np.sin(2 * np.pi * f * t) + 0.35 * np.sin(2 * np.pi * f * 2.76 * t) * expd(t, 0.1) + 0.2 * np.sin(2 * np.pi * f * 5.4 * t) * expd(t, 0.05)) * expd(t, 0.35)
        place(out, s * (0.6 + 0.4 * i / 6), i * 0.075)
    t = T(1.2)
    place(out, fband(noise(1.2, 21), 6000, 14000) * (1 - np.exp(-t / 0.05)) * expd(t, 0.45) * 0.15, 0.05)
    return fade(out, 0.002, 0.2)


def vhs_rewind():
    """VHS rewind: motor/tape whirr that rises then falls (1.8 s), tracking-noise bands, dropouts and a few glitch chirps."""
    d = 1.8
    t = T(d)
    n = len(t)
    p = t / d
    sweep = np.sin(np.pi * p) ** 1.2                                  # rise and fall
    # tape whirr: band noise whose centre rises, amplitude-modulated by the spool rotation
    wh = np.zeros(n)
    for lo, hi, a in ((300, 900, 1.0), (900, 2500, 0.8), (2500, 7000, 0.5)):
        wh += a * fband(noise(d, lo), lo, hi)
    rot = 0.55 + 0.45 * np.sin(2 * np.pi * (11 + 30 * sweep) * t)
    wh *= rot * (0.25 + 0.75 * sweep)
    # motor tone with rising pitch
    ph = 2 * np.pi * np.cumsum(90 + 520 * sweep) / SR
    motor = (np.sin(ph) + 0.5 * np.sin(2 * ph) + 0.25 * np.sin(3 * ph)) * (0.2 + 0.5 * sweep)
    # tracking noise: horizontal bars of hiss that scroll, with dropouts
    bars = np.clip(np.sin(2 * np.pi * (5.3 * t + 2 * sweep)) * 3, 0, 1) ** 2
    track = fband(noise(d, 31), 3500, 15000) * bars * 0.9
    drop = np.ones(n)
    for a, b in ((0.42, 0.47), (0.93, 0.99), (1.31, 1.34)):
        drop[int(a * SR):int(b * SR)] = 0.15
    out = (wh * 1.2 + motor * 0.7 + track) * drop
    # glitch chirps: short fast sweeps
    for at, f0, f1, dur in ((0.30, 900, 5200, 0.06), (0.70, 6000, 1200, 0.07), (1.12, 1500, 7000, 0.05), (1.52, 5000, 800, 0.09)):
        tt = T(dur)
        ph = 2 * np.pi * np.cumsum(np.linspace(f0, f1, len(tt))) / SR
        place(out, np.sign(np.sin(ph)) * 0.35 * np.hanning(len(tt)), at)
    # end: tape-stop clunk
    t2 = T(0.14)
    place(out, np.sin(2 * np.pi * 110 * t2) * expd(t2, 0.04) * 1.0 + fband(noise(0.14, 33), 200, 3000) * expd(t2, 0.03) * 0.7, d - 0.14)
    return fade(out, 0.01, 0.05)


def siren_pulse():
    """One emergency-siren wail (1.0 s): rises then falls, phase-continuous so it loops. Warm mid-heavy square-ish tone."""
    n = SR
    t = np.arange(n) / SR
    f = 420 + 380 * (0.5 - 0.5 * np.cos(2 * np.pi * t))
    ph = np.cumsum(f) / SR
    ph = ph * (round(ph[-1]) / ph[-1])        # whole number of cycles over the loop: seamless wrap
    ph *= 2 * np.pi
    s = np.sin(ph) + 0.45 * np.sin(2 * ph) + 0.3 * np.sin(3 * ph) + 0.18 * np.sin(5 * ph)
    s = np.tanh(1.6 * s)
    s = fband(s, 250, 4500)
    return s * (0.78 + 0.22 * np.sin(2 * np.pi * t - np.pi / 2))


def tank_rumble():
    """Diesel tank idle + track clatter, 4.0 s seamless loop. Firing rate 22 Hz and 11 Hz keep the loop periodic."""
    d = 4.0
    t = T(d)
    n = len(t)
    low = fband(noise(d, 41), 25, 130)
    pulse = 0.55 + 0.45 * np.sin(2 * np.pi * 22 * t) ** 2
    eng = low * pulse * 2.2
    eng += 0.5 * np.sin(2 * np.pi * 44 * t) + 0.3 * np.sin(2 * np.pi * 66 * t + 1.2) + 0.15 * np.sin(2 * np.pi * 110 * t)
    # idle lope: slow irregular surge
    eng *= 0.8 + 0.2 * np.sin(2 * np.pi * 0.5 * t) + 0.1 * np.sin(2 * np.pi * 1.25 * t + 2)
    # track clatter: periodic links hitting (8 per second per track, two offset tracks)
    r = rng(42)
    clat = np.zeros(n)
    for k in range(int(d * 16)):
        at = k / 16 + (0.01 if k % 2 else 0.0) + r.uniform(-0.004, 0.004)
        if at < d - 0.05:
            tt = T(0.04)
            place(clat, fband(noise(0.04, 500 + k), 400, 3000) * expd(tt, 0.007) * r.uniform(0.5, 1.0), at)
    mid = fband(noise(d, 43), 120, 500) * 0.35
    return eng + clat * 0.45 + mid


def tank_gun(seed=1, boom_f=48.0):
    """One tank cannon shot: sharp crack, chest boom with pitch drop, shock/rumble tail, debris, 2.6 s."""
    d = 2.6
    t = T(d)
    out = np.zeros(len(t))
    out += fband(noise(d, 60 + seed), 900, 11000) * expd(t, 0.018) * 1.4               # crack
    out += fband(noise(d, 70 + seed), 40, 400) * expd(t, 0.22) * 2.2                   # blast body
    f = boom_f + 70 * expd(t, 0.06)
    out += np.sin(2 * np.pi * np.cumsum(f) / SR) * expd(t, 0.45) * 2.0                 # boom
    out += fband(noise(d, 80 + seed), 60, 700) * np.clip((t - 0.1) / 0.1, 0, 1) * expd(t, 0.7) * 0.7  # reverb-ish tail
    r = rng(90 + seed)
    for k in range(5):                                                                 # debris
        place(out, fband(noise(0.05, 95 + seed * 7 + k), 1000, 6000) * expd(T(0.05), 0.012) * 0.2, 0.35 + r.uniform(0, 1.0))
    return fade(out, 0.0003, 0.2)


def shell_whistle():
    """Incoming shell: falling whistle then a dull far thump, 1.1 s."""
    d = 1.1
    t = T(d)
    f = 4200 - 3300 * (t / 0.9) ** 0.8
    ph = 2 * np.pi * np.cumsum(f) / SR
    w = (np.sin(ph) + 0.2 * np.sin(2 * ph)) * np.clip(t / 0.15, 0, 1) * np.clip((0.95 - t) / 0.05, 0, 1) * 0.6
    w += fband(noise(d, 110), 2500, 9000) * np.clip(t / 0.5, 0, 1) * 0.12 * (t < 0.95)
    tt = T(0.15)
    place(w, np.sin(2 * np.pi * 70 * tt) * expd(tt, 0.05) * 1.3, 0.95)
    return fade(w, 0.01, 0.02)


def shutter():
    """Roller shutter slamming down: slat ratchet clatter that speeds up, a rumble of the roll, ending in a heavy clank. 1.8 s,
    clank at 1.55 s."""
    d = 1.8
    out = np.zeros(int(d * SR))
    r = rng(120)
    at, k = 0.0, 0
    while at < 1.5:
        rate = 16 + 26 * (at / 1.5)
        tt = T(0.035)
        a = (0.4 + 0.6 * (at / 1.5)) * r.uniform(0.7, 1.0)
        place(out, (fband(noise(0.035, 200 + k), 700, 6500) + 0.8 * np.sin(2 * np.pi * r.uniform(1400, 2200) * tt)) * expd(tt, 0.007) * a, at)
        at += 1 / rate
        k += 1
    t = T(d)
    out += fband(noise(d, 121), 80, 700) * np.clip(t / 1.5, 0, 1) * (t < 1.55) * 0.5       # the curtain's rushing rumble
    # clank
    tt = T(0.9)
    cl = sum(a * np.sin(2 * np.pi * f * tt) * expd(tt, tau) for f, a, tau in ((310, 1.0, 0.2), (655, 0.8, 0.14), (1210, 0.6, 0.09), (2100, 0.35, 0.05)))
    cl += fband(noise(0.9, 122), 800, 8000) * expd(tt, 0.02) * 1.3 + np.sin(2 * np.pi * 62 * tt) * expd(tt, 0.1) * 1.4
    place(out, cl * 1.6, 1.55 - 0.0)
    out = out[:int(d * SR)]
    return fade(out, 0.002, 0.0)


def wall_thud():
    """Concrete wall slamming up through the table: deep sub thud + low rumble + grit, 3.0 s."""
    d = 3.0
    t = T(d)
    out = np.sin(2 * np.pi * np.cumsum(38 + 55 * expd(t, 0.08)) / SR) * expd(t, 0.5) * 2.2
    out += fband(noise(d, 130), 30, 220) * expd(t, 0.9) * 1.6
    out += fband(noise(d, 131), 300, 3500) * expd(t, 0.05) * 0.8 + fband(noise(d, 132), 150, 1500) * np.clip((t - 0.1) / 0.25, 0, 1) * expd(t, 0.6) * 0.4
    return fade(out, 0.0005, 0.4)


def glitch_zap():
    """Broken-wifi glitch: bit-crushed sweep + stuttering digital noise bursts, 0.8 s."""
    d = 0.8
    t = T(d)
    f = 3000 * expd(t, 0.25) + 200
    s = np.sign(np.sin(2 * np.pi * np.cumsum(f) / SR)) * 0.6
    gate = (np.sin(2 * np.pi * 23 * t) > -0.2).astype(float) * expd(t, 0.45)
    nz = fband(noise(d, 140), 1500, 12000) * ((np.sin(2 * np.pi * 37 * t + 1) > 0.3) * 0.9)
    out = (s + nz) * gate
    q = 12
    out = np.round(out * q) / q                                       # bit crush
    out = np.repeat(out[::3], 3)[:len(out)]                           # sample-rate crush
    z = np.sin(2 * np.pi * (1800 * expd(T(0.12), 0.05) + 120) * T(0.12)) * np.linspace(1, 0, int(0.12 * SR))
    place(out, z * 0.8, 0.0)
    return fade(out, 0.0005, 0.08)


def rocket_launch():
    """Miniature rocket: ignition crackle + rumble build (0-1.4 s), roaring lift-off (1.4-3.5), whoosh-away tail (to 5.0 s)."""
    d = 5.0
    t = T(d)
    n = len(t)
    nz = noise(d, 150)
    low = fband(nz, 30, 180)
    mid = fband(noise(d, 151), 150, 1200)
    hi = fband(noise(d, 152), 1500, 9000)
    build = np.clip(t / 1.4, 0, 1) ** 2 * 0.35 + np.clip((t - 1.4) / 0.6, 0, 1) * 0.65
    roar = build * np.where(t < 3.5, 1.0, np.exp(-(t - 3.5) / 0.9))
    eng = low * 2.2 * roar + mid * 1.0 * roar * (0.5 + 0.5 * np.clip((t - 1.2) / 1.0, 0, 1)) + hi * 0.5 * np.clip((t - 1.4) / 0.5, 0, 1) * np.where(t < 3.5, 1.0, np.exp(-(t - 3.5) / 0.6))
    # ignition crackle: random pops (0.3..1.6 s)
    r = rng(153)
    for k in range(60):
        at = r.uniform(0.2, 1.8)
        tt = T(0.02)
        place(eng, fband(noise(0.02, 300 + k), 1500, 9000) * expd(tt, 0.004) * r.uniform(0.3, 1.0) * (0.4 + at / 2), at)
    # whoosh-away: a swept band noise (high to low as it recedes), 3.0..5.0
    wc = 5000 * np.exp(-(t - 3.0).clip(0) / 0.9) + 400
    ph = np.cumsum(wc) / SR
    wh = fband(noise(d, 154), 300, 6000) * np.clip((t - 3.0) / 0.2, 0, 1) * np.exp(-(t - 3.0).clip(0) / 0.8) * 0.9
    # lift-off pressure thump
    tt = T(0.5)
    place(eng, np.sin(2 * np.pi * 55 * tt) * expd(tt, 0.15) * 2.0, 1.4)
    out = eng + wh
    return fade(out, 0.02, 0.15)


def impact_cold():
    """Short, cold low hit for stingers (0.9 s)."""
    t = T(0.9)
    out = np.sin(2 * np.pi * np.cumsum(55 + 60 * expd(t, 0.05)) / SR) * expd(t, 0.25) * 1.5
    out += fband(noise(0.9, 160), 200, 3000) * expd(t, 0.03) * 0.9
    return fade(out, 0.0005, 0.12)


def main():
    print('writing', OUT)
    save('phone_ring.wav', phone_ring())
    save('phone_pickup.wav', phone_pickup())
    save('tick.wav', tick())
    save('year_ticks.wav', year_ticks())
    save('padlock.wav', padlock())
    save('chime_flags.wav', chime_flags())
    save('vhs_rewind.wav', vhs_rewind())
    save('siren_pulse.wav', siren_pulse())
    save('tank_rumble.wav', tank_rumble())
    save('tank_gun1.wav', tank_gun(1, 48))
    save('tank_gun2.wav', tank_gun(2, 54))
    save('tank_gun3.wav', tank_gun(3, 44))
    save('shell_whistle.wav', shell_whistle())
    save('shutter.wav', shutter())
    save('wall_thud.wav', wall_thud())
    save('glitch_zap.wav', glitch_zap())
    save('rocket_launch.wav', rocket_launch())
    save('impact_cold.wav', impact_cold())


if __name__ == '__main__':
    main()
