#!/usr/bin/env python3
"""measure_shafts.py DIR [--kind stripes|patch] --out x.json
stripes : dominant periodic light/shadow bands (blinds shadows, light shafts): FFT peak of band-passed luma in period 24..400 px -> period, stripe angle (deg from vertical),
          lock-in amplitude (luma units), alpha_screen = amp / (255 - mean luma), michelson = amp/mean luma, plus peak-to-median power ratio.
patch   : hard-edged warm window-light patch on a wall: mask of saturated warm pixels (hue 40-70 deg, S>0.5, V>0.75); reports area %, luma lift = L_in / L_out (ring 25-60 px outside),
          saturation delta, and edge softness sigma (px) from the gradient across the boundary (sigma = step / (G * sqrt(2 pi)))."""
import sys, os, glob, json, argparse
import os as _os
for _v in ("OMP_NUM_THREADS","OPENBLAS_NUM_THREADS","MKL_NUM_THREADS"): _os.environ.setdefault(_v, "1")
import numpy as np, cv2
cv2.setNumThreads(1)
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import measure_light as ML

def stripes_frame(im):
    g = cv2.cvtColor(im, cv2.COLOR_BGR2GRAY).astype(np.float32)
    st = ML.stripes(g)
    amp = ML.stripe_contrast(g, st['period'], st['wave_angle'])
    ml = float(g.mean())
    return dict(period=st['period'], wave_angle=st['wave_angle'], stripe_angle=(st['wave_angle'] + 90) % 180, ratio=st['ratio'], amp=amp, mean_luma=ml, alpha_screen=amp / max(255 - ml, 1), michelson=amp / max(ml, 1))

def patch_frame(im):
    hsv = cv2.cvtColor(im, cv2.COLOR_BGR2HSV).astype(np.float32)
    h, s, v = hsv[..., 0] * 2, hsv[..., 1] / 255, hsv[..., 2] / 255
    m = ((h >= 40) & (h <= 70) & (s > 0.5) & (v > 0.75)).astype(np.uint8)
    m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((9, 9), np.uint8)); m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((25, 25), np.uint8))
    n, lab, st, _ = cv2.connectedComponentsWithStats(m)
    if n < 2: return None
    i = 1 + int(np.argmax(st[1:, cv2.CC_STAT_AREA])); a = st[i, cv2.CC_STAT_AREA]
    if a < 20000: return None
    mm = (lab == i).astype(np.uint8)
    ring = cv2.dilate(mm, np.ones((121, 121), np.uint8)) - cv2.dilate(mm, np.ones((51, 51), np.uint8))
    g = cv2.cvtColor(im, cv2.COLOR_BGR2GRAY).astype(np.float32)
    ring = ring.astype(bool) & (g > 60)
    if ring.sum() < 3000: return None
    Lin, Lout = g[mm > 0].mean(), g[ring].mean()
    Sin, Sout = s[mm > 0].mean(), s[ring].mean()
    # edge softness: signed-distance profile of saturation across the patch boundary (bins of 2 px); width = 10-90 % transition distance (px)
    din = cv2.distanceTransform(mm, cv2.DIST_L2, 5); dout = cv2.distanceTransform(1 - mm, cv2.DIST_L2, 5); sd = np.where(mm > 0, din, -dout)
    band = np.abs(sd) < 80; idx = ((sd[band] + 80) // 2).astype(int)
    prof = np.bincount(idx, weights=s[band], minlength=80) / np.maximum(np.bincount(idx, minlength=80), 1)
    lo, hi = prof[:15].mean(), prof[-15:].mean()
    if hi - lo < 0.1: return None
    f = (prof - lo) / (hi - lo)
    p10 = np.argmax(f > 0.1) * 2 - 80; p90 = np.argmax(f > 0.9) * 2 - 80
    sig = float(abs(p90 - p10)) / 2.56
    return dict(area_pct=100 * a / mm.size, lift=float(Lin / Lout), L_in=float(Lin), L_out=float(Lout), sat_in=float(Sin), sat_out=float(Sout), edge_sigma=float(sig), edge_10_90=float(abs(p90 - p10)))

if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('dirs', nargs='+'); ap.add_argument('--kind', default='stripes'); ap.add_argument('--out'); a = ap.parse_args(); res = {}
    for d in a.dirs:
        rows = []
        for f in sorted(glob.glob(d + '/*.png')):
            im = cv2.imread(f); r = (stripes_frame if a.kind == 'stripes' else patch_frame)(im)
            if r: rows.append(dict(frame=os.path.basename(f), **r))
        res[d] = rows
        print('==', d, len(rows), 'frames')
        for k in (rows[0] if rows else {}):
            if k == 'frame': continue
            v = np.array([r[k] for r in rows]); print(f'   {k:12s} mean {v.mean():8.3f}  p10 {np.percentile(v,10):8.3f}  p90 {np.percentile(v,90):8.3f}')
    if a.out: json.dump(res, open(a.out, 'w'), indent=1)
