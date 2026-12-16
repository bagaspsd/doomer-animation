"""kit_audio.bgm - procedural background-music generators with section-driven arrangement automation (numpy only).

    from kit_audio import bgm
    x = bgm.render('quirky', duration=60, bpm=108, key='D', sections=None, seed=3)      # stereo (2, n) @ 44.1 kHz
    bgm.STYLES.keys()   -> quirky, suspense, tension, triumphant, sneaky, lofi

`sections`: None (auto) or a list of {"t": seconds, "kind": "intro|verse|build|drop|break|outro|hit"} (a section lasts until the next
entry).  Section changes snap to the bar grid.  Each style maps section kind -> which layers play and how loud (arrangement automation);
`build` adds a riser + snare/tick roll, `drop` starts with a cymbal+sub impact, `break` low-passes the whole bed, `outro` ends with a
ring-out stinger (ending="stinger") or a fade (ending="fade").
`grid_offset` shifts the bar grid so bar 1 can land on a chosen moment (e.g. a hook word).  Pure function of its arguments.
"""
from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np

from . import dsp, instruments as I
from .dsp import SR, rng

NOTE = {'C': 0, 'C#': 1, 'DB': 1, 'D': 2, 'D#': 3, 'EB': 3, 'E': 4, 'F': 5, 'F#': 6, 'GB': 6, 'G': 7, 'G#': 8, 'AB': 8, 'A': 9, 'A#': 10,
        'BB': 10, 'B': 11}
MODES = {'major': [0, 2, 4, 5, 7, 9, 11], 'minor': [0, 2, 3, 5, 7, 8, 10], 'dorian': [0, 2, 3, 5, 7, 9, 10],
         'mixolydian': [0, 2, 4, 5, 7, 9, 10], 'phrygian': [0, 1, 3, 5, 7, 8, 10], 'harmonic_minor': [0, 2, 3, 5, 7, 8, 11]}
PENTA = {'major': [0, 2, 4, 7, 9], 'minor': [0, 3, 5, 7, 10], 'dorian': [0, 3, 5, 7, 9], 'mixolydian': [0, 2, 4, 7, 10],
         'phrygian': [0, 1, 3, 7, 8], 'harmonic_minor': [0, 3, 5, 7, 11]}


def parse_key(key):
    k = key.upper().replace('MAJOR', '').replace('MINOR', '').strip()
    return NOTE[k]


# ------------------------------------------------------------------------------ context
@dataclass
class Ctx:
    bpm: float
    root: int            # pitch class
    mode: str
    seed: int
    duration: float
    grid_offset: float
    width: float
    swing: float = 0.0
    spb: float = field(init=False)
    bar: float = field(init=False)

    def __post_init__(self):
        self.spb = 60.0 / self.bpm
        self.bar = 4 * self.spb

    def nbars(self):
        return int(np.ceil((self.duration - self.grid_offset) / self.bar)) + 1

    def t_of(self, bar, beat=0.0):
        """time (s) of position `beat` (in beats, 16th = 0.25) inside bar index `bar` (0-based; bar 0 starts at grid_offset)."""
        b = beat
        if self.swing and (b * 2) % 1 == 0.5 * 1 and False:
            pass
        if self.swing:
            # swing the off-8th (b*2 odd) later by swing*0.5 of an 8th
            e = b * 2
            if abs(e - round(e)) < 1e-6 and int(round(e)) % 2 == 1:
                b += self.swing * 0.5
        return self.grid_offset + (bar * 4 + b) * self.spb

    def scale_note(self, deg, octave=4):
        """MIDI of scale degree `deg` (0-based, may exceed 6 / be negative) around octave (C4 = 60 root octave)."""
        sc = MODES[self.mode]
        o, i = divmod(deg, 7)
        return 12 * (octave + 1) + self.root + sc[i] + 12 * o

    def penta_note(self, idx, octave=4):
        sc = PENTA[self.mode]
        o, i = divmod(idx, 5)
        return 12 * (octave + 1) + self.root + sc[i] + 12 * o

    def chord(self, deg, octave=3, kind='triad'):
        ns = [self.scale_note(deg + k, octave) for k in ((0, 2, 4) if kind == 'triad' else (0, 2, 4, 6))]
        return ns


# ------------------------------------------------------------------------------ section handling
KINDS = ('intro', 'verse', 'build', 'drop', 'break', 'outro', 'hit')


def auto_sections(duration, bpm, grid_offset=0.0, kinds_pattern=None):
    """Default arrangement: intro(2 bars) then cycles [verse 4, build 1, drop 4, break 2] ... final outro (2 bars)."""
    bar = 4 * 60.0 / bpm
    nb = int(np.ceil((duration - grid_offset) / bar))
    pat = kinds_pattern or [('verse', 4), ('build', 1), ('drop', 4), ('break', 2)]
    out = [(0, 'intro')]
    b = 2
    body_end = max(2, nb - 2)
    i = 0
    while b < body_end:
        k, L = pat[i % len(pat)]
        out.append((b, k))
        b += L
        i += 1
    out.append((max(b, nb - 2), 'outro'))
    return [{'t': grid_offset + bb * bar, 'kind': k} for bb, k in out]


def section_table(sections, ctx):
    """list of (bar_start, kind) sorted & snapped to bar indices."""
    tab = []
    for s in sections:
        b = int(round((s['t'] - ctx.grid_offset) / ctx.bar))
        tab.append((max(b, 0), s['kind']))
    tab.sort()
    if not tab or tab[0][0] > 0:
        tab.insert(0, (0, 'intro'))
    # dedupe
    out = []
    for b, k in tab:
        if out and out[-1][0] == b:
            out[-1] = (b, k)
        else:
            out.append((b, k))
    return out


def kind_at(tab, bar):
    k = tab[0][1]
    for b, kk in tab:
        if b <= bar:
            k = kk
        else:
            break
    return k


# ------------------------------------------------------------------------------ note cache / events
class Events:
    def __init__(self):
        self.ev = []  # (t, layer, fn_name, args tuple, kwargs tuple, gain_db, pan)

    def add(self, t, layer, fn, *args, g=0.0, pan=0.0, **kw):
        self.ev.append((float(t), layer, fn, args, tuple(sorted(kw.items())), float(g), float(pan)))


_CACHE: dict = {}


def _render_note(fn, args, kw):
    key = (fn, args, kw)
    v = _CACHE.get(key)
    if v is None:
        v = getattr(I, fn)(*args, **dict(kw))
        if len(_CACHE) > 4000:
            _CACHE.clear()
        _CACHE[key] = v
    return v


# ------------------------------------------------------------------------------ style definitions
# Each style: dict(
#   bpm=(lo, hi, default), keys=[...], mode=..., layers={layer: {kind: gain_db}}, build=callable(ctx, ev, tab, rng) )
STYLES: dict = {}


def style(name, **meta):
    def deco(fn):
        STYLES[name] = dict(meta, build=fn, name=name)
        return fn
    return deco


def _progression(ctx, r, choices):
    p = choices[int(r.integers(0, len(choices)))]
    return p


def _rest_mask(r, n, p_rest):
    return r.random(n) < p_rest


def _motif(ctx, r, length_beats=8, density=0.5, rng_idx=(0, 8), step=0.5):
    """Random melodic motif on the pentatonic scale: list of (beat, pent_idx, dur_beats)."""
    out = []
    b = 0.0
    idx = int(r.integers(rng_idx[0] + 2, rng_idx[1] - 2))
    while b < length_beats - 1e-6:
        if r.random() < density:
            idx = int(np.clip(idx + r.choice([-2, -1, -1, 0, 1, 1, 2, 3]), rng_idx[0], rng_idx[1]))
            d = float(r.choice([0.25, 0.5, 0.5, 1.0])) * 1.0
            out.append((b, idx, d))
            b += max(step, d)
        else:
            b += step
    return out


# ============================================================ QUIRKY
@style('quirky', bpm=(98, 120, 108), keys=['D', 'G', 'C', 'F', 'A'], mode='mixolydian', swing=0.12,
       layers={
           'bass': {'intro': -2, 'verse': 0, 'build': 0, 'drop': 1, 'break': None, 'outro': -2, 'hit': 0},
           'chords': {'verse': -3, 'build': -3, 'drop': -1, 'outro': -3},
           'lead': {'intro': -2, 'verse': -1, 'drop': 1, 'outro': -2, 'build': -4},
           'perc': {'verse': -3, 'build': -2, 'drop': 0, 'outro': -4},
           'kit': {'drop': 0, 'build': -2, 'verse': -6},
           'sparkle': {'intro': -3, 'verse': -5, 'drop': -3, 'break': -2, 'outro': -3}})
def _quirky(ctx, ev, tab, r):
    prog_opts = [[0, 3, 4, 3], [0, 5, 3, 4], [0, 3, 0, 4], [5, 3, 0, 4], [0, 4, 5, 3]]
    prog = _progression(ctx, r, prog_opts)
    motif = _motif(ctx, r, 8, 0.62, (2, 11))
    motif_b = _motif(ctx, r, 8, 0.55, (3, 12))
    nb = ctx.nbars()
    for bar in range(nb):
        kind = kind_at(tab, bar)
        deg = prog[(bar // 1) % 4]
        triad = ctx.chord(deg, 3)
        root = triad[0] - 12
        sw = ctx.t_of
        # --- bass: oom-pah with approach note
        pat = [(0, root, 0.4), (1.5, triad[2] - 12, 0.3), (2, root, 0.4), (3.5, triad[1] - 12 if kind != 'drop' else root + 12, 0.25)]
        if bar % 4 == 3:
            pat = [(0, root, 0.4), (1, triad[2] - 12, 0.3), (2, triad[1] - 12, 0.3), (3, ctx.scale_note(deg - 1, 2), 0.4)]
        for b, m, d in pat:
            ev.add(sw(bar, b), 'bass', 'tuba', m + 12, d * ctx.spb * 1.8, g=-1, pan=-0.05)
        # --- chords: offbeat strums
        for b in (0.5, 1.5, 2.5, 3.5):
            if kind in ('verse', 'build', 'drop', 'outro') and (kind != 'verse' or b != 3.5 or bar % 2):
                for k, m in enumerate(triad):
                    ev.add(sw(bar, b) + k * 0.008, 'chords', 'ukulele' if kind != 'drop' else 'banjo', m + 12, 0.18, g=-3 - 0.5 * k, pan=0.2)
        # --- lead motif (2-bar phrase over 4-bar cycle, A/B)
        m_ = motif if (bar // 2) % 2 == 0 else motif_b
        if bar % 2 == 0:
            for b, idx, d in m_:
                if kind == 'build' and r.random() < 0.3:
                    continue
                inst = 'marimba' if kind != 'drop' else 'xylophone'
                ev.add(sw(bar, b), 'lead', inst, ctx.penta_note(idx, 4) + (12 if inst == 'xylophone' else 0), d * ctx.spb * 0.9, g=-2, pan=-0.2)
        # --- sparkle
        if bar % 4 == 0 and r.random() < 0.8:
            for k in range(3):
                ev.add(sw(bar, 0.25 * k + 3.0), 'sparkle', 'glock', ctx.penta_note(7 + 2 * k, 5), 0.15, g=-8, pan=0.3)
        # --- perc
        for b in (0.5, 1.5, 2.5, 3.5):
            ev.add(sw(bar, b), 'perc', 'shaker', g=-6 + (2 if b in (1.5, 3.5) else 0), pan=0.3)
        for b in (1, 3):
            ev.add(sw(bar, b), 'perc', 'rimshot' if kind != 'drop' else 'clap', g=-5, pan=0.1)
        if bar % 2 == 1:
            ev.add(sw(bar, 3.75), 'perc', 'woodblock', 1050.0, 38, g=-6)
        # --- kit (kick/snare) drive
        for b in (0, 2):
            ev.add(sw(bar, b), 'kit', 'soft_kick', 52.0, g=-1)
        if kind in ('drop',):
            ev.add(sw(bar, 3.5), 'kit', 'soft_kick', 52.0, g=-3)
            for b in (1, 3):
                ev.add(sw(bar, b), 'kit', 'snare', 0.2, 32 + bar, g=-7)


# ============================================================ SUSPENSE (fit to the 5 reference beds)
@style('suspense', bpm=(92, 106, 98), keys=['D', 'A', 'G', 'E'], mode='minor', swing=0.0,
       layers={
           'sub': {'intro': -2, 'verse': 0, 'build': 0, 'drop': 1, 'break': -6, 'outro': -3, 'hit': 0},
           'plucks': {'intro': -6, 'verse': -2, 'build': -3, 'drop': -1, 'outro': -5},
           'strings': {'verse': -9, 'build': -6, 'drop': -4, 'break': -7, 'outro': -9},
           'ticks': {'verse': -6, 'build': -3, 'drop': -4, 'intro': -8},
           'swells': {'intro': -6, 'verse': -8, 'build': -2, 'drop': -4, 'break': -6, 'outro': -6},
           'hits': {'drop': 0, 'break': -3, 'build': -4}})
def _suspense(ctx, ev, tab, r):
    """Measured reference bed: pulsing sub-bass notes of 0.25-0.55 s (duty ~65 %), sparse pizzicato/kalimba/marimba arps in minor/dorian,
    soft noise swells and ticks. Chord roots walk i - VI - III - VII style."""
    prog = [0, 5, 2, 6] if r.random() < 0.5 else [0, 3, 5, 4]
    motif = _motif(ctx, r, 8, 0.45, (3, 12))
    nb = ctx.nbars()
    for bar in range(nb):
        kind = kind_at(tab, bar)
        deg = prog[bar % 4]
        triad = ctx.chord(deg, 2)
        root = triad[0]
        # sub-bass rhythm: steady pulse with dropouts, note lengths 1/4 .. 1/2 note
        pats = [[(0, 0.5), (1.0, 0.25), (1.75, 0.25), (2.5, 0.5), (3.5, 0.25)], [(0, 0.25), (0.75, 0.25), (1.5, 0.25), (2, 0.75), (3.5, 0.25)],
                [(0, 0.75), (1.5, 0.25), (2, 0.5), (3, 0.25), (3.5, 0.25)], [(0, 0.25), (0.5, 0.25), (1.5, 0.25), (2.5, 0.25), (3, 0.5)]]
        pat = pats[(bar + int(r.integers(0, 2))) % len(pats)]
        for b, dlen in pat:
            m = root + (0 if r.random() < 0.8 else 7)
            ev.add(ctx.t_of(bar, b), 'sub', 'sub_bass', m, dlen * ctx.spb * 0.8, g=0)
        # hat/shaker air + clap-ish ticks give the 2-8 kHz content the references have
        for b in np.arange(0.5, 4, 1.0):
            ev.add(ctx.t_of(bar, float(b)), 'ticks', 'shaker', 0.09, 300 + bar * 4 + int(b * 3), 0.7, g=-8, pan=0.2)
        if kind in ('verse', 'build', 'drop') and bar % 2 == 1:
            ev.add(ctx.t_of(bar, 3.5), 'ticks', 'hat', 0.05, 400 + bar, True, g=-12, pan=-0.2)
        # sustained strings pad every 2 bars
        if bar % 2 == 0:
            for k, m in enumerate(triad):
                ev.add(ctx.t_of(bar, 0), 'strings', 'strings_sustain', m + 24 + (12 if k == 2 else 0), 2 * ctx.bar * 0.97, g=-12 - k, pan=(-0.15, 0.0, 0.15)[k], att=0.5, rel=0.6)
        # plucks: motif sparse arpeggio on chord tones & scale
        if bar % 2 == 0:
            for b, idx, d in motif:
                if r.random() < 0.8:
                    inst = ('kalimba', 'pizzicato', 'marimba', 'glock')[int(r.integers(0, 4))] if kind == 'drop' else ('pizzicato', 'kalimba')[int(r.integers(0, 2))]
                    ev.add(ctx.t_of(bar, b), 'plucks', inst, ctx.penta_note(idx, 4) + (12 if inst == 'glock' else 0), d * ctx.spb, g=-2 - float(r.random() * 3), pan=float(r.uniform(-0.3, 0.3)))
        # ticks (clock-like)
        for b in np.arange(0, 4, 0.5):
            if r.random() < 0.55:
                ev.add(ctx.t_of(bar, float(b)), 'ticks', 'woodblock', 1300.0, 41, g=-10 + (3 if b % 1 == 0 else 0), pan=0.15)
        # noise swell (reverse-cymbal like) at end of every 4th bar
        if bar % 2 == 1:
            ev.add(ctx.t_of(bar, 0.0), 'swells', 'swell_noise', ctx.bar, 77 + bar, g=-9)
        if kind == 'drop' and bar % 4 == 0:
            ev.add(ctx.t_of(bar, 0), 'hits', 'timpani', 43.0, 1.2, 5, g=-5)
        if kind == 'drop':
            ev.add(ctx.t_of(bar, 2), 'hits', 'tom', 90.0, 0.3, 6, g=-8)


# ============================================================ TENSION
@style('tension', bpm=(76, 96, 86), keys=['C', 'D', 'E', 'A'], mode='phrygian', swing=0.0,
       layers={
           'drone': {'intro': -2, 'verse': 0, 'build': 0, 'drop': 1, 'break': 0, 'outro': -2, 'hit': 0},
           'heart': {'verse': -3, 'build': -1, 'drop': 0, 'outro': -6},
           'ticks': {'intro': -6, 'verse': -4, 'build': -2, 'drop': -3, 'outro': -8},
           'stabs': {'verse': -6, 'build': -3, 'drop': -1, 'outro': -8},
           'pulse': {'build': -4, 'drop': -1},
           'hits': {'drop': 0, 'break': -4, 'build': -6, 'hit': 0}})
def _tension(ctx, ev, tab, r):
    nb = ctx.nbars()
    root0 = 12 * 3 + ctx.root
    for bar in range(nb):
        kind = kind_at(tab, bar)
        # drone: root + fifth (+ b2 for phrygian colour), re-struck every 2 bars
        if bar % 2 == 0:
            for k, m in enumerate((root0, root0 + 7, root0 + 12, root0 + 13 if (bar // 2) % 3 == 2 else root0 + 15)):
                ev.add(ctx.t_of(bar, 0), 'drone', 'strings_sustain', m, 2 * ctx.bar * 0.98, g=-5 - 1.5 * k, pan=(-0.2, 0.2, -0.1, 0.1)[k], att=0.9, rel=0.8, bright=0.7)
        # heartbeat: double thump on beats 1 and 3
        for b in (0, 0.5, 2, 2.5):
            ev.add(ctx.t_of(bar, b), 'heart', 'soft_kick', 46.0 if b % 1 == 0 else 52.0, g=-2 if b % 1 == 0 else -6)
        # accelerating ticks in build
        step = 0.5 if kind != 'build' else 0.25
        for b in np.arange(0, 4, step):
            ev.add(ctx.t_of(bar, float(b)), 'ticks', 'clave', g=-14 + (2 if b % 1 == 0 else 0), pan=-0.2)
        # stabs: sparse high dissonant plucks (minor 2nd / tritone)
        if bar % 2 == 1 and r.random() < 0.7:
            m = ctx.scale_note(int(r.integers(0, 5)), 5)
            for dm in (0, 1 if r.random() < 0.5 else 6):
                ev.add(ctx.t_of(bar, float(r.choice([0.5, 1.5, 2.75]))), 'stabs', 'bell', m + dm, 1.5, 0.6, g=-9, pan=float(r.uniform(-0.3, 0.3)))
        if kind == 'build':
            ev.add(ctx.t_of(bar, 0), 'pulse', 'swell_noise', ctx.bar, 5 + bar, g=-8, up=True)
            for b in np.arange(0, 4, 0.5):
                ev.add(ctx.t_of(bar, float(b)), 'pulse', 'snare', 0.12, 40 + int(b * 4), g=-14 + 1.5 * b)
        if kind == 'drop' and bar % 2 == 0:
            ev.add(ctx.t_of(bar, 0), 'hits', 'timpani', 41.0, 1.5, 9, g=-3)
            ev.add(ctx.t_of(bar, 2), 'hits', 'tom', 70.0, 0.4, 10, g=-7)


# ============================================================ TRIUMPHANT
@style('triumphant', bpm=(112, 132, 120), keys=['C', 'D', 'F', 'G', 'Bb'], mode='major', swing=0.0,
       layers={
           'brass': {'verse': -3, 'build': -4, 'drop': 0, 'outro': -2, 'intro': -6},
           'strings': {'intro': -5, 'verse': -4, 'build': -3, 'drop': -3, 'break': -4, 'outro': -4},
           'bass': {'verse': -1, 'build': -1, 'drop': 0, 'outro': -2},
           'drums': {'verse': -4, 'build': -2, 'drop': 0, 'outro': -4},
           'glock': {'intro': -6, 'verse': -9, 'drop': -5, 'outro': -6},
           'hits': {'drop': 0, 'outro': 0, 'build': -4}})
def _triumphant(ctx, ev, tab, r):
    nb = ctx.nbars()
    prog = [0, 4, 5, 3] if r.random() < 0.5 else [0, 3, 4, 0]
    fan = [(0, 0, 1.0), (1.0, 2, 0.5), (1.5, 4, 0.5), (2, 7, 1.5), (3.5, 4, 0.5)]   # fanfare motif (beat, scale deg, dur)
    for bar in range(nb):
        kind = kind_at(tab, bar)
        deg = prog[bar % 4]
        triad = ctx.chord(deg, 3)
        # sustained strings
        if bar % 2 == 0:
            for k, m in enumerate(triad):
                ev.add(ctx.t_of(bar, 0), 'strings', 'strings_sustain', m + 12, 2 * ctx.bar * 0.97, g=-5 - k, pan=(-0.2, 0, 0.2)[k], att=0.2, rel=0.3, bright=1.2)
        # brass fanfare phrase every 2 bars, harmony in thirds
        if bar % 2 == 0:
            for b, dg, d in fan:
                m = ctx.scale_note(deg + dg, 4)
                ev.add(ctx.t_of(bar, b), 'brass', 'brass', m, d * ctx.spb * 0.95, g=-2)
                ev.add(ctx.t_of(bar, b), 'brass', 'brass', ctx.scale_note(deg + dg + 2, 4), d * ctx.spb * 0.95, g=-6, pan=0.2)
        # bass: root-fifth march
        for b, m in ((0, triad[0] - 24), (1, triad[0] - 12), (2, triad[2] - 24), (3, triad[0] - 12)):
            ev.add(ctx.t_of(bar, b), 'bass', 'tuba', m + 12, 0.28, g=-2)
        # drums: marching snare + kick + clap
        for b in (0, 2):
            ev.add(ctx.t_of(bar, b), 'drums', 'kick', 54.0, 0.3, 1.0, 50, g=-2)
        for b in (1, 3):
            ev.add(ctx.t_of(bar, b), 'drums', 'snare', 0.22, 70 + bar, g=-5)
            ev.add(ctx.t_of(bar, b), 'drums', 'clap', 91, g=-9)
        for b in np.arange(0.5, 4, 1.0):
            ev.add(ctx.t_of(bar, float(b)), 'drums', 'hat', 0.06, 95, False, g=-12)
        if kind == 'build':
            for b in np.arange(0, 4, 0.25):
                ev.add(ctx.t_of(bar, float(b)), 'drums', 'snare', 0.1, 120 + int(b * 4), g=-12 + 1.0 * b)
            ev.add(ctx.t_of(bar, 0), 'hits', 'swell_noise', ctx.bar, 9, g=-7, up=True)
        if kind == 'drop' and bar % 4 == 0:
            ev.add(ctx.t_of(bar, 0), 'hits', 'cymbal', 2.0, 51, g=-8)
            ev.add(ctx.t_of(bar, 0), 'hits', 'timpani', 48.0, 1.2, 11, g=-4)
        # glock arpeggio
        if bar % 2 == 1:
            for k in range(8):
                ev.add(ctx.t_of(bar, 0.5 * k), 'glock', 'glock', triad[k % 3] + 24, 0.2, g=-10, pan=0.3)
        if kind == 'outro' and bar == nb - 1:
            pass


# ============================================================ SNEAKY
@style('sneaky', bpm=(88, 104, 96), keys=['C', 'D', 'E', 'G'], mode='dorian', swing=0.1,
       layers={
           'walk': {'intro': -2, 'verse': 0, 'build': 0, 'drop': 1, 'break': -4, 'outro': -3},
           'snaps': {'verse': -4, 'build': -3, 'drop': -2, 'outro': -6},
           'vibes': {'verse': -4, 'build': -5, 'drop': -2, 'intro': -6, 'outro': -5},
           'melody': {'verse': -3, 'drop': -1, 'outro': -4},
           'ticks': {'intro': -8, 'verse': -7, 'build': -4, 'drop': -6},
           'hits': {'drop': 0, 'break': -3, 'build': -5}})
def _sneaky(ctx, ev, tab, r):
    nb = ctx.nbars()
    prog = [0, 0, 3, 4]
    motif = _motif(ctx, r, 8, 0.5, (2, 9), step=0.5)
    for bar in range(nb):
        kind = kind_at(tab, bar)
        deg = prog[bar % 4]
        triad = ctx.chord(deg, 3)
        root = triad[0] - 12
        walk = [root, triad[1] - 12, triad[2] - 12, ctx.scale_note(deg + 1, 2) if bar % 4 != 3 else root + 1]
        for k, m in enumerate(walk):
            ev.add(ctx.t_of(bar, k), 'walk', 'pizzicato', m + 12, 0.18, 61 + k, g=-1, pan=-0.05)
        for b in (1, 3):
            ev.add(ctx.t_of(bar, b), 'snaps', 'finger_snap', 45, g=-4 + (r.random() - 0.5) * 2, pan=0.15)
        if bar % 2 == 0:
            for b, idx, d in motif:
                ev.add(ctx.t_of(bar, b), 'melody', 'brass' if bar % 4 else 'bassoon', ctx.penta_note(idx, 4) - 12 + 12, d * ctx.spb * 0.7, **({'mute': True} if bar % 4 else {}), g=-3, pan=-0.15)
        # vibes comping: chord stabs on the &-of-2
        for k, m in enumerate(triad):
            ev.add(ctx.t_of(bar, 2.5) + 0.006 * k, 'vibes', 'vibes', m + 12, 0.4, 7, g=-4 - k)
        for b in (0.5, 1.5, 2.5, 3.5):
            if r.random() < 0.7:
                ev.add(ctx.t_of(bar, b), 'ticks', 'clave', 39, g=-9, pan=0.2)
        if kind == 'drop' and bar % 4 == 0:
            ev.add(ctx.t_of(bar, 0), 'hits', 'cymbal', 1.0, 43, g=-12)


# ============================================================ LOFI
@style('lofi', bpm=(70, 86, 78), keys=['C', 'F', 'A', 'D'], mode='dorian', swing=0.3,
       layers={
           'keys': {'intro': -2, 'verse': 0, 'build': 0, 'drop': 0, 'break': -2, 'outro': -3},
           'bass': {'verse': -1, 'build': -1, 'drop': 0, 'outro': -3},
           'drums': {'verse': -2, 'build': -2, 'drop': 0, 'outro': -5},
           'melody': {'verse': -6, 'drop': -3, 'outro': -6},
           'crackle': {'intro': -2, 'verse': -2, 'build': -2, 'drop': -2, 'break': -2, 'outro': -2}})
def _lofi(ctx, ev, tab, r):
    nb = ctx.nbars()
    prog = [(1, 'min7'), (4, 'dom7'), (0, 'maj7'), (5, 'min7')] if ctx.mode == 'major' else [(0, 'min9'), (3, 'dom7'), (6, 'maj7'), (4, 'min7')]
    motif = _motif(ctx, r, 8, 0.4, (4, 12), step=0.5)
    for bar in range(nb):
        kind = kind_at(tab, bar)
        deg, qual = prog[bar % 4]
        base = ctx.scale_note(deg, 3)
        iv = {'min7': (0, 3, 7, 10), 'dom7': (0, 4, 7, 10), 'maj7': (0, 4, 7, 11), 'min9': (0, 3, 7, 14)}[qual]
        for k, i_ in enumerate(iv):
            ev.add(ctx.t_of(bar, 0) + 0.012 * k, 'keys', 'epiano', base + i_ + 12, ctx.bar * 0.95, 11 + k, 0.7, g=-5 - 0.7 * k, pan=-0.15 + 0.1 * k)
        if bar % 2 == 1:
            for k, i_ in enumerate(iv):
                ev.add(ctx.t_of(bar, 2.5) + 0.01 * k, 'keys', 'epiano', base + i_ + 12, 0.6, 11 + k, 0.6, g=-9 - 0.7 * k, pan=-0.15 + 0.1 * k)
        broot = base - 12
        for b, m, d in ((0, broot, 1.4), (2.5, broot, 0.9), (3.5, broot + 7, 0.4)):
            ev.add(ctx.t_of(bar, b), 'bass', 'sub_bass', m, d * ctx.spb, 16, 0.15, g=-3)
        for b in (0, 2.5):
            ev.add(ctx.t_of(bar, b), 'drums', 'soft_kick', 55.0, g=-2)
        for b in (1, 3):
            ev.add(ctx.t_of(bar, b), 'drums', 'snare', 0.18, 50 + bar, 160.0, 0.7, 0.7, g=-9)
        for b in np.arange(0, 4, 0.5):
            ev.add(ctx.t_of(bar, float(b)), 'drums', 'hat', 0.05, 60 + int(b * 2), False, 0.7, g=-14 + (2 if b % 1 == 0 else 0), pan=0.2)
        if bar % 2 == 0:
            for b, idx, d in motif:
                if r.random() < 0.75:
                    ev.add(ctx.t_of(bar, b), 'melody', 'kalimba' if (bar // 2) % 2 else 'vibes', ctx.penta_note(idx, 4), d * ctx.spb, g=-4, pan=0.25)
        if bar == 0:
            ev.add(ctx.t_of(bar, 0), 'crackle', 'vinyl_crackle', ctx.nbars() * ctx.bar, 5, 14.0, g=-26)


# ------------------------------------------------------------------------------ extra synth-only fns exposed to the event renderer
def _swell_noise(d, seed, up=False):
    """Noise riser / reverse-cymbal style swell (mono)."""
    n = int(d * SR)
    t = np.arange(n) / SR
    x = dsp.noise(d, seed)[:n]
    x = dsp.sweep_filter(x, 500, 9000, 2, blocks=16) if up else dsp.ffilt(x, 1500, 9000)
    e = (t / d) ** 2.2
    return x * e * np.clip((d - t) / 0.02, 0, 1)


I.swell_noise = _swell_noise     # make available to event renderer


# ------------------------------------------------------------------------------ render
def render(style_name='quirky', duration=60.0, bpm=None, key=None, mode=None, sections=None, seed=1, grid_offset=0.0, width=0.5,
           ending='stinger', reverb_wet=None, level_lufs=-24.0, layers_off=(), intensity=1.0, swing=None):
    """Render a background-music bed. Returns stereo float array (2, round(duration*SR)), loudness-normalised to `level_lufs`.

    layers_off: layer names to mute (e.g. ('lead',)) | intensity: 0..1 scales the number of active layers/density (0.5 = sparse bed).
    """
    st = STYLES[style_name]
    r = rng(seed * 7919 + sum(map(ord, style_name)) * 31 % 9973)
    bpm = float(bpm or st['bpm'][2])
    k = key if key is not None else st['keys'][int(r.integers(0, len(st['keys'])))]
    ctx = Ctx(bpm=bpm, root=parse_key(k), mode=mode or st['mode'], seed=seed, duration=duration, grid_offset=grid_offset, width=width,
              swing=st.get('swing', 0.0) if swing is None else swing)
    secs = sections or auto_sections(duration, bpm, grid_offset)
    tab = section_table(secs, ctx)
    ev = Events()
    st['build'](ctx, ev, tab, r)
    N = int(round(duration * SR))
    # sections: add transitions (impact/riser) at kind changes
    _transitions(ctx, ev, tab, r, st)
    layers: dict = {}
    lay_map = st['layers']
    rr = rng(seed + 1)
    for (t, layer, fn, args, kw, g, pan) in ev.ev:
        if layer in layers_off or t >= duration or t < -1:
            continue
        bar = int(np.floor((t - ctx.grid_offset + 1e-6) / ctx.bar))
        kind = kind_at(tab, max(bar, 0))
        if layer == 'xtra':
            lg = 0.0
        else:
            lg = lay_map.get(layer, {}).get(kind, 'x')
            if lg == 'x' or lg is None:
                continue
        if intensity < 1.0 and layer not in ('sub', 'bass', 'walk', 'drone', 'xtra') and rr.random() > (0.25 + 0.75 * intensity):
            continue
        x = _render_note(fn, args, kw)
        buf = layers.setdefault(layer, np.zeros((2, N)))
        pn = np.clip(pan * (0.35 + 1.3 * ctx.width), -1, 1)
        dsp.mix_into(buf, x, t, g + lg, pn)
    # sum layers with simple per-layer tone
    wet_default = {'quirky': 0.14, 'suspense': 0.25, 'tension': 0.3, 'triumphant': 0.22, 'sneaky': 0.2, 'lofi': 0.25}[style_name]
    wet = wet_default if reverb_wet is None else reverb_wet
    dry = np.zeros((2, N))
    for name, b in layers.items():
        dry += b
    # sections with break: low-pass the whole bed smoothly
    dry = _break_filter(dry, ctx, tab)
    out = dry
    if wet > 0:
        w = dsp.convolve(np.stack([out[0], out[1]]), dsp.synth_ir(rt60=0.9 if style_name in ('tension', 'suspense') else 0.55, seed=seed))[:, :N]
        w = np.stack([dsp.ffilt(c, lo=160, order=2) for c in w])   # keep the sub-bass dry (no low-end smear)
        out = out * (1 - 0.3 * wet) + w * wet * 1.3
    out = dsp.compress(out, thresh_db=-22, ratio=2.2, attack=0.01, release=0.15)
    if style_name == 'lofi':
        out = np.stack([dsp.ffilt(c, 70, 5200, 2) for c in out])
        out = _tape_wobble(out)
    # width control (reference beds are ~mono: S/M -10..-16 dB)
    m_, s_ = (out[0] + out[1]) / 2, (out[0] - out[1]) / 2
    sc = 0.2 + 1.2 * width
    out = np.stack([m_ + s_ * sc, m_ - s_ * sc])
    # ending
    if ending == 'fade':
        k = min(N, int(2.0 * SR))
        out[:, -k:] *= np.linspace(1, 0, k) ** 1.5
    else:
        k = min(N, int(0.6 * SR))
        out[:, -k:] *= np.linspace(1, 0, k)
    cur = dsp.lufs(out)
    out = out * dsp.undb(level_lufs - cur)
    return out


def _break_filter(x, ctx, tab):
    N = x.shape[1]
    w = np.zeros(N)
    t = np.arange(N) / SR
    for i, (b, k) in enumerate(tab):
        t0 = ctx.grid_offset + b * ctx.bar
        t1 = ctx.grid_offset + (tab[i + 1][0] * ctx.bar if i + 1 < len(tab) else 1e9)
        if k == 'break':
            ramp = np.clip((t - t0) / 0.3, 0, 1) * np.clip((t1 - t) / 0.5, 0, 1)
            w = np.maximum(w, ramp)
    if not w.any():
        return x
    lp = np.stack([dsp.ffilt(c, 60, 1800, 2) for c in x])
    return x * (1 - w) + lp * w


def _tape_wobble(x, depth=0.0016, rate=0.55):
    N = x.shape[1]
    t = np.arange(N) / SR
    shift = depth * SR / (2 * np.pi * rate) * np.sin(2 * np.pi * rate * t) + depth * SR / (2 * np.pi * 3.1) * 0.3 * np.sin(2 * np.pi * 3.1 * t)
    idx = np.clip(np.arange(N) + shift, 0, N - 2)
    i0 = idx.astype(int)
    fr = idx - i0
    return x[:, i0] * (1 - fr) + x[:, i0 + 1] * fr


def _transitions(ctx, ev, tab, r, st):
    """Riser into drop, cymbal+sub impact on drop, reverse swell + pickup into others; routed to the always-on 'xtra' layer."""
    for i, (b, k) in enumerate(tab):
        t0 = ctx.t_of(b, 0)
        if k == 'drop':
            ev.add(t0, 'xtra', 'cymbal', 1.6, 90 + b, 1.0, g=-14)
            ev.add(t0, 'xtra', 'kick', 42.0, 0.6, 1.2, 55, g=-4)
        if k == 'build' and 'pulse' not in st['layers']:
            ev.add(t0, 'xtra', 'swell_noise', min(ctx.bar * 1, 2.5), 70 + b, True, g=-14)
        if k == 'break' and i > 0:
            ev.add(t0, 'xtra', 'cymbal', 1.2, 92 + b, 0.6, g=-18)
        if k == 'outro' and i > 0:
            ev.add(t0, 'xtra', 'glock', 74, 0.4, g=-14)
