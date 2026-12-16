#!/usr/bin/env python3
"""look_gate.py : pass/fail gate for the world look. Single frames overlap too much (any one frame of a reference can look 'odd'), so the gate works on WINDOWS of frames
(default 10 consecutive 1-fps frames = 10 s). Tolerances = variance of the window medians over all reference windows.
  build : look_gate.py build REF_DIR_OR_MP4... --out docs/motion/look_gate.json [--cache c.json] [--win 10] [--step 5]
          per metric: lo/hi = [p5, p95] of the window medians, widened by 10 % of the band width.
  check : look_gate.py check INPUT... --gate docs/motion/look_gate.json [--fps 1] [--win 10] [--min-fail 3]
          every window of INPUT is judged; window FAILS when >= --min-fail gate metrics are out of band; clip FAILS when >= 50 % of its windows fail (a clip shorter than a window = one window).
  loo   : look_gate.py loo REF1 REF2 REF3 [--extra DIR...] : leave-one-reference-out false-reject rate (band built from two refs, tested on the third) + held-out extras.
DEFECT GATE (primary verdict): 6 one-sided tests (bare_edge_frac high, n_objects low, ink_cov low, sat_mean high, outline_p90 low, ink_thick low), each limit = p95/p5 of ALL reference window medians;
a window FAILS when >= 3 of 6 trigger (leave-one-reference-out false-reject 11 %, measured); a clip FAILS when >= 50 % of windows fail or > 2 % of frames are flat/blank (rms contrast < 5).
The 15 broad two-sided bands (lo/hi) are kept as information only: they reject 29 % of leave-one-out reference windows at >=3 outliers, so they are not used for the verdict.
Metrics are look_metrics.frame_metrics at 1080 px wide; frames of mp4 inputs are sampled at --fps."""
import sys, os, json, glob, argparse, subprocess
import numpy as np, cv2
from multiprocessing import Pool
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import look_metrics as LM

GATE = ['ink_cov', 'ink_thin', 'ink_mid', 'ink_thick', 'outline_p90', 'bare_edge_frac', 'strong_edge_density', 'n_objects', 'inked_area_frac',
        'flat_frac', 'tone_colors90', 'sat_mean', 'rms_contrast', 'luma_p50', 'edge_density']

def _one(f):
    im = cv2.imread(f)
    return None if im is None else {k: v for k, v in LM.frame_metrics(im).items() if not k.startswith('_')}

def frames_of(p, fps):
    if os.path.isdir(p): return sorted(glob.glob(p + '/*.png') + glob.glob(p + '/*.jpg'))
    if p.lower().endswith(('.png', '.jpg')): return [p]
    d = '/tmp/lg_%s_%g' % (os.path.basename(p), fps); os.makedirs(d, exist_ok=True)
    if not glob.glob(d + '/*.png'): subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', p, '-vf', f'fps={fps},scale=1080:-2', d + '/t%04d.png'])
    return sorted(glob.glob(d + '/*.png'))

def metrics_for(p, fps, cache):
    key = os.path.abspath(p) + f'@{fps}'
    if cache is not None and key in cache: return cache[key]
    fs = frames_of(p, fps)
    with Pool(4) as pool: rows = pool.map(_one, fs)
    rows = [dict(frame=os.path.basename(f), **r) for f, r in zip(fs, rows) if r]
    if cache is not None: cache[key] = rows
    return rows

def windows(rows, win, step):
    if len(rows) <= win: return [rows]
    return [rows[i:i + win] for i in range(0, len(rows) - win + 1, step)]

def wmed(w):
    return {m: float(np.median([r[m] for r in w if m in r])) for m in GATE if any(m in r for r in w)}

def band(winmeds):
    g = {}
    for m in GATE:
        v = np.array([w[m] for w in winmeds if m in w]); lo, hi = np.percentile(v, [5, 95]); wd = hi - lo
        g[m] = dict(lo=float(lo - 0.1 * wd), hi=float(hi + 0.1 * wd), p5=float(lo), p50=float(np.median(v)), p95=float(hi), n=int(len(v)))
    return g

DEFECTS = [('bare_edge_frac', 'hi', 'objects drawn without ink'), ('n_objects', 'lo', 'empty world: too few inked objects'), ('ink_cov', 'lo', 'too little ink'),
           ('sat_mean', 'hi', 'over-saturated'), ('outline_p90', 'lo', 'outlines too thin'), ('ink_thick', 'lo', 'characters not inked thick')]

def defect_thresholds(winmeds):
    return {m: dict(dir=d, thr=float(np.percentile([w[m] for w in winmeds if m in w], 95 if d == 'hi' else 5)), why=why) for m, d, why in DEFECTS}

def defects(wm, dt):
    return [m for m, x in dt.items() if m in wm and (wm[m] > x['thr'] if x['dir'] == 'hi' else wm[m] < x['thr'])]

def judge(wm, g, min_fail):
    bad = [m for m in GATE if m in wm and m in g and not (g[m]['lo'] <= wm[m] <= g[m]['hi'])]
    return bad, len(bad) >= min_fail

if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('mode', choices=['build', 'check', 'loo']); ap.add_argument('inputs', nargs='+')
    ap.add_argument('--out'); ap.add_argument('--gate'); ap.add_argument('--cache'); ap.add_argument('--fps', type=float, default=3, help='sampling rate for mp4 inputs (window = 10 s of frames); dirs are used as-is (1 frame = 1 s assumed for the reference dirs)')
    ap.add_argument('--win', type=int, default=10); ap.add_argument('--step', type=int, default=5); ap.add_argument('--min-fail', type=int, default=3); ap.add_argument('--extra', nargs='*', default=[])
    a = ap.parse_args()
    cache = json.load(open(a.cache)) if a.cache and os.path.exists(a.cache) else ({} if a.cache else None)
    if a.mode == 'build':
        wms = []
        for p in a.inputs: wms += [wmed(w) for w in windows(metrics_for(p, a.fps, cache), a.win, a.step)]
        g = band(wms); json.dump(dict(defect_tests=defect_thresholds(wms), metrics=g, n_windows=len(wms), win=a.win, step=a.step, refs=[os.path.basename(p) for p in a.inputs]), open(a.out, 'w'), indent=1)
        print('gate written', a.out, len(wms), 'reference windows')
        for m, x in g.items(): print(f'  {m:20s} [{x["lo"]:8.3f}, {x["hi"]:8.3f}]  (window-median p50 {x["p50"]:.3f})')
    elif a.mode == 'check':
        G = json.load(open(a.gate)); g = G['metrics']; dt = G['defect_tests']
        for p in a.inputs:
            rows = metrics_for(p, a.fps, cache)
            isv = p.lower().endswith('.mp4'); wn = int(round(G['win'] * a.fps)) if isv else G['win']; ws = windows(rows, wn, max(1, int(round(a.step * (a.fps if isv else 1))))); nf = 0
            blank = sum(1 for r in rows if r.get('rms_contrast', 99) < 5) / max(len(rows), 1)
            print(f'== {p}: {len(rows)} frames, {len(ws)} windows; blank/flat frames {100*blank:.1f}% (limit 2 %)')
            for w in ws:
                wm = wmed(w); d = defects(wm, dt); bad, _ = judge(wm, g, 99); fail = len(d) >= 3; nf += fail
                print(f'   window {w[0]["frame"]}..{w[-1]["frame"]}: defect tests triggered {len(d)}/6 -> {"FAIL" if fail else "ok"}  {[(m, round(wm[m], 3), ("<" if dt[m]["dir"]=="lo" else ">") + f"{dt[m]["thr"]:.3f}") for m in d]}  | broad-band outliers: {bad}')
            verdict = 'FAIL' if (nf >= 0.5 * len(ws) or blank > 0.02) else 'PASS'
            print(f'   => clip {verdict} ({nf}/{len(ws)} windows with >=3 of 6 defects{"; blank frames" if blank > 0.02 else ""})')
    else:
        refs = a.inputs; W = {p: [wmed(w) for w in windows(metrics_for(p, a.fps, cache), a.win, a.step)] for p in refs}
        for t in refs:
            tr = [w for p in refs if p != t for w in W[p]]; g = band(tr)
            res = [judge(w, g, a.min_fail) for w in W[t]]
            print(f'LOO test on {os.path.basename(t)} (band from the other two refs): {sum(r[1] for r in res)}/{len(res)} windows fail')
        g = band([w for p in refs for w in W[p]])
        for p in a.extra:
            ws = windows(metrics_for(p, a.fps, cache), a.win, a.step); res = [judge(wmed(w), g, a.min_fail) for w in ws]
            print(f'held-out {os.path.basename(p)}: {sum(r[1] for r in res)}/{len(res)} windows fail')
    if a.cache: json.dump(cache, open(a.cache, 'w'))
