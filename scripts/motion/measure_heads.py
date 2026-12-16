#!/usr/bin/env python3
"""measure_heads.py DIR... --out heads.json : closed round shapes (heads, clocks, lamp shades) -> outline width (radial run, px @1080) and calibrated wobble.
Per shape: width p10/p50/p90, wobble rms (uncalibrated; synthetic calibration: recovers 0.59 of true rms, noise floor 0.1-0.15 px), 'clean' = p90-p10 <= 4.5 px (ring not merged with hair/neck/neighbours).
Aggregates mean/p10/p90 over CLEAN shapes."""
import sys, os, glob, json, argparse
import os as _os
for _v in ("OMP_NUM_THREADS","OPENBLAS_NUM_THREADS","MKL_NUM_THREADS"): _os.environ.setdefault(_v, "1")
import numpy as np, cv2
cv2.setNumThreads(1)
from multiprocessing import Pool
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import inkmod

def one(path):
    img = cv2.imread(path)
    if img.shape[1] != 1080: img = cv2.resize(img, (1080, int(img.shape[0] * 1080 / img.shape[1])), interpolation=cv2.INTER_AREA)
    S = inkmod.ink_strokes(img); _, shapes = inkmod.round_rings(img, S)
    out = []
    for sh in shapes:
        h = inkmod.head_outline(img, sh)
        if h and h['n'] >= 25:
            r = h['run']; out.append(dict(frame=os.path.basename(path), d=sh['d'], p10=float(np.percentile(r, 10)), p50=float(np.median(r)), p90=float(np.percentile(r, 90)), wob=float(np.sqrt((h['wobble'] ** 2).mean())), n=h['n']))
    return out

if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('dirs', nargs='+'); ap.add_argument('--out'); a = ap.parse_args(); res = {}
    for d in a.dirs:
        fs = sorted(glob.glob(d + '/*.png'))
        with Pool(4) as p: rows = [x for r in p.map(one, fs) for x in r]
        clean = [r for r in rows if r['p90'] - r['p10'] <= 4.5]
        w = np.array([r['p50'] for r in clean]); wb = np.array([r['wob'] for r in clean])
        fr = sorted(set(r['frame'] for r in clean))
        res[os.path.basename(d.rstrip('/'))] = dict(rows=rows, clean_frames=fr)
        print(f'== {d}: {len(fs)} frames, {len(rows)} shapes, {len(clean)} clean in {len(fr)} frames')
        if len(clean): print('   width p50 per shape: mean %.1f p10 %.1f p90 %.1f | wobble rms (uncal): mean %.2f p10 %.2f p90 %.2f | calibrated mean %.2f' % (w.mean(), *np.percentile(w, [10, 90]), wb.mean(), *np.percentile(wb, [10, 90]), wb.mean() / 0.59))
    if a.out: json.dump(res, open(a.out, 'w'), indent=1)
