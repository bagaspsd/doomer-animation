"""profile(video, words=None, mix/voice/bed=None) -> flat dict of scalar QA metrics + 'series' for plots.
METRICS gives, per metric: group, tier (A = matters most for 'looks expensive'/'edited like the reference', B = supporting), unit, text."""
import json, os, sys, pickle, hashlib
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import vidmetrics as vm

# name: (group, tier, unit, description)
METRICS = {
    # ---- pacing / editing
    'cuts_per_min':        ('pacing', 'A', '/min', 'shot boundaries per minute (hard cuts, whips and dissolves)'),
    'shot_median_s':       ('pacing', 'A', 's', 'median shot length'),
    'shot_p90_s':          ('pacing', 'B', 's', '90th percentile shot length (longest holds)'),
    'shot_p10_s':          ('pacing', 'B', 's', '10th percentile shot length (quick beats)'),
    'shots_under_1s_pct':  ('pacing', 'B', '%', 'share of shots shorter than 1 s'),
    'first_cut_s':         ('pacing', 'B', 's', 'time of the first cut (hook speed)'),
    'cuts_on_word_pct':    ('pacing', 'B', '%', 'cuts within 0.12 s of a spoken word start'),
    'wpm':                 ('pacing', 'B', 'wpm', 'spoken words per minute'),
    # ---- camera
    'motion_time_pct':     ('camera', 'A', '%', 'share of in-shot time with visible global motion (flow energy > 3% frame-width/s)'),
    'zoom_move_pct':       ('camera', 'B', '%', 'share of in-shot time with a push/pull (|zoom| > 3 %/s)'),
    'zoom_rate_median':    ('camera', 'B', '%/s', 'median |zoom rate| while moving'),
    'flow_energy_median':  ('camera', 'A', '%w/s', 'median mean-flow magnitude (camera + parallax + character motion) in frame widths per second x100'),
    'jitter':              ('camera', 'B', '%w/s', 'handheld jitter: high-pass residual of the camera translation x100'),
    # ---- tone / colour
    'luma_mean':           ('tone', 'B', '', 'mean luminance'),
    'luma_p5':             ('tone', 'B', '', '5th percentile luminance (black level)'),
    'luma_p95':            ('tone', 'B', '', '95th percentile luminance (white level)'),
    'contrast':            ('tone', 'A', '', 'p95-p5 luminance span per frame'),
    'luma_std':            ('tone', 'B', '', 'luminance std per frame'),
    'sat_mean':            ('tone', 'B', '', 'mean HSV saturation'),
    'colourfulness':       ('tone', 'B', '', 'Hasler-Susstrunk colourfulness /255'),
    'warmth':              ('tone', 'B', '', 'mean (R-B)/255'),
    'vignette':            ('tone', 'B', '', 'edge-vs-centre luminance fall-off'),
    # ---- richness / depth
    'colour_entropy':      ('richness', 'A', 'bits', 'entropy of the 64-bin colour histogram per frame (palette richness)'),
    'n_colours':           ('richness', 'A', '', 'distinct 12-bit colours holding >0.1 % of the frame'),
    'edge_density':        ('richness', 'A', '', 'fraction of pixels with a strong edge (detail density)'),
    'local_contrast':      ('richness', 'A', '', 'mean local (9x9) luminance std: texture / micro-contrast'),
    'flat_frac':           ('richness', 'A', '', 'fraction of 20 px tiles that are flat (std<0.012): flat-shaded / empty areas'),
    'flat_dom_pct':        ('richness', 'A', '%', 'share of frames where more than 45 % of tiles are flat'),
    'blur_frac':           ('richness', 'A', '', 'fraction of tiles with luminance structure but no sharp edge: defocus / depth-of-field proxy'),
    'untextured_frac':     ('richness', 'A', '', 'fraction of 9x9 neighbourhoods with no luminance variation at all (flat fills, smooth gradients)'),
    'interior_texture':    ('richness', 'A', '', 'fine detail (|Laplacian|) away from edges: painted texture, noise, material grain'),
    'chroma_tile_var':     ('richness', 'B', '', 'colour variation inside 20 px tiles (painterly colour breakup)'),
    'sharp_spread':        ('richness', 'B', '', 'p90-p30 of per-tile peak edge strength: sharp subject vs soft background'),
    'ink_thin_frac':       ('richness', 'B', '', 'thin near-black structure (ink outlines) fraction'),
    'dark_frac':           ('richness', 'B', '', 'fraction of near-black pixels'),
    # ---- captions
    'cap_presence_pct':    ('captions', 'B', '%', 'frames with a detected burned-in caption'),
    'cap_cy':              ('captions', 'B', '', 'caption vertical centre (0 top .. 1 bottom)'),
    'cap_width':           ('captions', 'B', '', 'caption line width / frame width'),
    'cap_height':          ('captions', 'B', '', 'caption line height / frame height'),
    'cap_change_per_s':    ('captions', 'B', '/s', 'caption box changes per second (word-by-word cadence)'),
    # ---- characters
    'head_presence_pct':   ('chars', 'B', '%', 'frames with at least one detected cartoon head'),
    'head_size_median':    ('chars', 'B', '', 'median head diameter / frame width (when present)'),
    'head_size_p90':       ('chars', 'B', '', '90th percentile head diameter / frame width'),
    # ---- audio
    'lufs':                ('audio', 'B', 'LUFS', 'integrated loudness'),
    'true_peak':           ('audio', 'B', 'dBFS', 'true peak'),
    'lra':                 ('audio', 'B', 'LU', 'loudness range'),
    'bed_under_voice_db':  ('audio', 'A', 'dB', 'non-voice layer level relative to voice while speaking'),
    'hits_per_min':         ('audio', 'A', '/min', 'broadband hits (sfx attacks) in the non-voice layer per minute'),
    'cuts_with_sfx_pct':   ('audio', 'B', '%', 'cuts with a broadband hit within -0.15..+0.25 s'),
    'share_above_4k_db':   ('audio', 'B', 'dB', 'share of mix energy above 4 kHz (brightness / air)'),
    'stereo_side_db':      ('audio', 'B', 'dB', 'side vs mid level (stereo width)'),
}


def _q(a, p):
    a = np.asarray([x for x in a if x is not None and np.isfinite(x)], float)
    return float(np.percentile(a, p)) if len(a) else None


def video_profile(path, words=None, progress=False, cache=None):
    """words: list of (start, end) seconds."""
    if cache and os.path.exists(cache):
        r = pickle.load(open(cache, 'rb'))
    else:
        r = vm.analyse(path, progress=progress)
        if cache:
            pickle.dump(r, open(cache, 'wb'))
    meta, cuts = r['meta'], r['cuts']
    dur = meta['duration']
    P = {}
    # ---- shots
    b = [0.0] + list(cuts) + [dur]
    lens = np.diff(b)
    keep = lens  # all shots
    P['n_shots'] = int(len(lens))
    P['cuts_per_min'] = len(cuts) / dur * 60
    P['shot_mean_s'] = float(lens.mean())
    P['shot_median_s'] = float(np.median(lens))
    P['shot_p10_s'] = float(np.percentile(lens, 10))
    P['shot_p90_s'] = float(np.percentile(lens, 90))
    P['shots_under_1s_pct'] = float((lens < 1).mean() * 100)
    P['shots_over_4s_pct'] = float((lens > 4).mean() * 100)
    P['first_cut_s'] = float(cuts[0]) if len(cuts) else dur
    P['max_shot_s'] = float(lens.max())
    if words:
        ws = np.array([w[0] for w in words])
        P['cuts_on_word_pct'] = float(np.mean([np.abs(ws - c).min() <= 0.12 for c in cuts]) * 100) if len(cuts) else None
        span = (words[-1][1] - words[0][0])
        P['wpm'] = float(len(words) / max(span, 1) * 60)
    # ---- camera (exclude +-3 frames around cuts: whips/dissolves are not camera moves)
    fl = r['flows']
    ok = np.ones(len(fl), bool)
    for c in cuts:
        i = int(round(c * vm.AFPS))
        ok[max(0, i - 4):i + 5] = False
    ok[0] = False
    idx = [i for i in range(len(fl)) if ok[i] and fl[i] is not None]
    E = np.array([fl[i]['energy'] for i in idx]) * 100
    Z = np.array([fl[i]['zoom'] for i in idx]) * 100
    TX = np.array([fl[i]['tx'] for i in idx]) * 100
    TY = np.array([fl[i]['ty'] for i in idx]) * 100
    P['motion_time_pct'] = float((E > 3).mean() * 100)
    P['zoom_move_pct'] = float((np.abs(Z) > 3).mean() * 100)
    P['zoom_rate_median'] = float(np.median(np.abs(Z)[np.abs(Z) > 3])) if (np.abs(Z) > 3).any() else 0.0
    P['flow_energy_median'] = float(np.median(E))
    # jitter: translation minus its 5-frame moving average, within shots
    def hp(x):
        k = np.ones(5) / 5
        return x - np.convolve(x, k, mode='same')
    P['jitter'] = float(np.mean(np.hypot(hp(TX), hp(TY)))) if len(TX) > 10 else 0.0
    # ---- stills
    S = r['still']
    ts = np.array(r['t_still'])
    # drop frames within 0.3 s of a cut for look metrics? keep all (look does not care)
    for k, name in [('luma_mean', 'luma_mean'), ('luma_p5', 'luma_p5'), ('luma_p95', 'luma_p95'), ('contrast_p95_p5', 'contrast'),
                    ('luma_std', 'luma_std'), ('sat_mean', 'sat_mean'), ('colourfulness', 'colourfulness'), ('warmth', 'warmth'),
                    ('vignette', 'vignette'), ('colour_entropy', 'colour_entropy'), ('n_colours_01pct', 'n_colours'),
                    ('edge_density', 'edge_density'), ('local_contrast', 'local_contrast'), ('flat_frac', 'flat_frac'),
                    ('blur_frac', 'blur_frac'), ('sharp_spread', 'sharp_spread'), ('ink_thin_frac', 'ink_thin_frac'), ('untextured_frac', 'untextured_frac'), ('interior_texture', 'interior_texture'), ('chroma_tile_var', 'chroma_tile_var'), ('dark_frac', 'dark_frac')]:
        P[name] = _q(S[k], 50)
    P['flat_dom_pct'] = float((np.array(S['flat_frac']) > 0.45).mean() * 100)
    # ---- captions
    caps = r['caps']
    pres = [c is not None for c in caps]
    P['cap_presence_pct'] = float(np.mean(pres) * 100)
    cc = [c for c in caps if c]
    if cc:
        P['cap_cy'] = _q([c['cy'] for c in cc], 50)
        P['cap_width'] = _q([c['wfrac'] for c in cc], 50)
        P['cap_height'] = _q([c['hfrac'] for c in cc], 50)
        ch = 0
        for a, bb in zip(caps[:-1], caps[1:]):
            if (a is None) != (bb is None):
                ch += 1
            elif a and bb and (abs(a['wfrac'] - bb['wfrac']) > 0.03 or abs(a['cx'] - bb['cx']) > 0.03):
                ch += 1
        P['cap_change_per_s'] = ch / dur
    # ---- heads
    hd = r['heads']
    P['head_presence_pct'] = float(np.mean([len(h) > 0 for h in hd]) * 100)
    sizes = [max(x[0] for x in h) for h in hd if h]
    P['head_size_median'] = _q(sizes, 50)
    P['head_size_p90'] = _q(sizes, 90)
    P['_cuts'] = [float(c) for c in cuts]
    P['_duration'] = dur
    return P, r


def audio_profile(mix, voice=None, bed=None, cuts=None):
    import audiometrics as am
    a = am.analyse_audio(mix, voice, bed, cuts)
    a.pop('onsets', None) if False else None
    return a
