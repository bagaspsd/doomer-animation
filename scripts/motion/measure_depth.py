#!/usr/bin/env python3
"""measure_depth.py FRAMES... --out depth.json
Edge-spread blur estimator. For every Canny edge pixel: dL = plateau-to-plateau luma step along the gradient normal (smallest window k in 8,16,32,48 px
whose doubled window changes the step by <12%), sigma = dL / (G * sqrt(2 pi)) with G = peak gradient of the 1.2 px-smoothed luma at the edge.
Per frame: n_sharp (sigma<1.6), n_blur (sigma>=3), blur_sigma_med/p10/p90 over blurred edges, edge_sigma_sharp_med, and tile map fraction.
A frame 'has DoF' when n_sharp>=1500 and n_blur>=1500."""
import sys, os, glob, json, argparse
import os as _os
for _v in ("OMP_NUM_THREADS","OPENBLAS_NUM_THREADS","MKL_NUM_THREADS"): _os.environ.setdefault(_v, "1")
import numpy as np, cv2
cv2.setNumThreads(1)
from multiprocessing import Pool

from scipy.ndimage import map_coordinates
def samp(img, x, y):
    return map_coordinates(img, [y, x], order=1, mode='nearest')

def frame_blur(path):
    im = cv2.imread(path)
    if im is None: return None
    if im.shape[1] != 1080: im = cv2.resize(im, (1080, int(im.shape[0] * 1080 / im.shape[1])), interpolation=cv2.INTER_AREA)
    g = cv2.cvtColor(im, cv2.COLOR_BGR2GRAY).astype(np.float32)
    gs = cv2.GaussianBlur(g, (0, 0), 1.2)
    gx = cv2.Sobel(gs, cv2.CV_32F, 1, 0, ksize=3) / 8; gy = cv2.Sobel(gs, cv2.CV_32F, 0, 1, ksize=3) / 8
    G = np.hypot(gx, gy)
    ed = cv2.Canny(cv2.GaussianBlur(g, (0, 0), 1.0).astype(np.uint8), 12, 30) > 0
    ys, xs = np.nonzero(ed)
    if len(ys) > 40000:
        sel = np.random.default_rng(0).choice(len(ys), 40000, replace=False); ys, xs = ys[sel], xs[sel]
    Gv = G[ys, xs]; keep = Gv > 0.4
    ys, xs, Gv = ys[keep], xs[keep], Gv[keep]
    nx, ny = gx[ys, xs] / Gv, gy[ys, xs] / Gv
    ks = [8, 16, 32, 48, 96]
    def step(k):
        return samp(gs, xs + nx * k, ys + ny * k) - samp(gs, xs - nx * k, ys - ny * k)
    S = {k: step(k) for k in ks}
    dL = np.full(len(xs), np.nan)
    done = np.zeros(len(xs), bool)
    for k, k2 in zip(ks[:-1], ks[1:]):
        a, b = np.abs(S[k]), np.abs(S[k2])
        ok = (~done) & (b > 18) & (np.abs(b - a) < 0.12 * b) & (S[k] * S[k2] > 0)
        dL[ok] = b[ok]; done |= ok
    v = ~np.isnan(dL)
    sig = dL[v] / (Gv[v] * np.sqrt(2 * np.pi))
    r = dict(frame=os.path.basename(path), n_edges=int(v.sum()))
    if len(sig) < 200: return r
    sharp = sig < 1.6; blur = sig >= 3.0
    r.update(n_sharp=int(sharp.sum()), n_blur=int(blur.sum()), sharp_sigma_med=float(np.median(sig[sharp])) if sharp.any() else None)
    if blur.sum() >= 50:
        r.update(blur_sigma_med=float(np.median(sig[blur])), blur_sigma_p10=float(np.percentile(sig[blur], 10)), blur_sigma_p90=float(np.percentile(sig[blur], 90)))
    r['dof'] = bool(sharp.sum() >= 1500 and blur.sum() >= 1500)
    # where is the blur: share of blurred edges in the top / bottom / left / right outer 25 % bands
    H, W = g.shape
    xb, yb = xs[v][blur], ys[v][blur]
    if len(xb): r.update(blur_cx=float(xb.mean() / W), blur_cy=float(yb.mean() / H))
    return r

if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('inputs', nargs='+'); ap.add_argument('--out')
    a = ap.parse_args(); res = {}
    for p in a.inputs:
        fs = sorted(glob.glob(p + '/*.png')) if os.path.isdir(p) else [p]
        with Pool(4) as pool: rows = [r for r in pool.map(frame_blur, fs) if r]
        res[os.path.basename(p.rstrip('/'))] = rows
        dof = [r for r in rows if r.get('dof') and 'blur_sigma_med' in r]
        print('==', p, len(rows), 'frames;', len(dof), 'with DoF')
        if dof:
            v = np.array([r['blur_sigma_med'] for r in dof]); print('   blur sigma (px @1080) per DoF frame: mean %.1f p10 %.1f p90 %.1f' % (v.mean(), np.percentile(v, 10), np.percentile(v, 90)))
        ss = np.array([r['sharp_sigma_med'] for r in rows if r.get('sharp_sigma_med')]); 
        if len(ss): print('   sharp edge sigma: mean %.2f p10 %.2f p90 %.2f' % (ss.mean(), np.percentile(ss, 10), np.percentile(ss, 90)))
    if a.out: json.dump(res, open(a.out, 'w'), indent=1)
