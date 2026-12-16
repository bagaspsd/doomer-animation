#!/usr/bin/env python3
"""measure_light.py FRAMES... --out light.json
Per frame (1080 wide):
  stripes : dominant periodic band pattern (light shafts / blinds shadows). 2-D FFT of the band-passed luma; peak/median power ratio, stripe angle (deg from vertical),
            period (px), contrast alpha = amplitude of the dominant band / (255 - mean luma)  (screen-blend alpha estimate) and michelson = amp/mean.
  glow    : bright blobs (luma>=245, area 300..80000, not touching border): radial luma profile; r50 / r10 = radius (px, from blob edge) where the excess over the
            background annulus (r 350..450) falls to 50 % / 10 %.
  rim     : for each closed round shape (heads): luma at depth 0-6 px inside the ink minus plateau (depth 25-45) per 12 angular sectors; rim present if max excess >= 12; rim width = depth where excess halves.
  vignette: radial fit of flat-region linear brightness Y(r)=Y0(1-k r^2) per hue cluster; k spread across clusters.
"""
import sys, os, glob, json, argparse
import os as _os
for _v in ("OMP_NUM_THREADS","OPENBLAS_NUM_THREADS","MKL_NUM_THREADS"): _os.environ.setdefault(_v, "1")
import numpy as np, cv2
cv2.setNumThreads(1)
from multiprocessing import Pool
sys.path.insert(0, os.path.dirname(__file__))
import inkmod

def load(path):
    im = cv2.imread(path)
    if im is not None and im.shape[1] != 1080: im = cv2.resize(im, (1080, int(im.shape[0] * 1080 / im.shape[1])), interpolation=cv2.INTER_AREA)
    return im

def stripes(g):
    s = cv2.resize(g, (270, 480), interpolation=cv2.INTER_AREA)        # 4x down: periods 12..1000 px
    b = cv2.GaussianBlur(s, (0, 0), 1.0) - cv2.GaussianBlur(s, (0, 0), 12)
    b = b * np.outer(np.hanning(b.shape[0]), np.hanning(b.shape[1]))
    P = np.abs(np.fft.fftshift(np.fft.fft2(b))) ** 2
    H, W = P.shape; cy, cx = H // 2, W // 2
    yy, xx = np.mgrid[:H, :W]; fy, fx = (yy - cy) / H, (xx - cx) / W
    f = np.hypot(fx * 270 / 270, fy * 480 / 480)             # cycles per (normalised) image; convert below
    fpx = np.hypot((xx - cx) / W * 270 / 4, (yy - cy) / H * 480 / 4)   # placeholder, recomputed
    kx = (xx - cx) / W * 270; ky = (yy - cy) / H * 480      # cycles/ (4px units)
    fr = np.hypot(kx, ky) / 270 * 270                         # cycles per 270 columns... use direct below
    cyc_x = (xx - cx) / 270.0; cyc_y = (yy - cy) / 480.0     # cycles per downsampled pixel
    freq = np.hypot(cyc_x, cyc_y)                             # cycles / down-px
    period = np.where(freq > 0, 4.0 / np.maximum(freq, 1e-9), 0)   # px at 1080
    band = (period > 24) & (period < 400)
    Pm = np.where(band, P, 0)
    j = np.unravel_index(np.argmax(Pm), Pm.shape)
    ratio = Pm[j] / (np.median(P[band]) + 1e-9)
    ang = np.degrees(np.arctan2(cyc_x[j], cyc_y[j]))          # direction of the wave vector, from vertical
    stripe_angle = (ang + 90) % 180                           # stripe lines run perpendicular to the wave vector
    # amplitude: project the band-passed image on the dominant wave
    return dict(ratio=float(ratio), period=float(period[j]), wave_angle=float(ang % 180), amp_power=float(np.sqrt(Pm[j] * 2) / b.size * 2))

def stripe_contrast(g, period, wave_angle):
    # amplitude of the dominant sinusoid by lock-in on the full-res luma (low-pass 2 px)
    g = cv2.resize(g, None, fx=0.5, fy=0.5, interpolation=cv2.INTER_AREA); period = period / 2          # amplitude of a >=24 px period is unaffected by 2x down-sampling
    k = 1.0 / period; a = np.radians(wave_angle)
    yy, xx = np.mgrid[:g.shape[0], :g.shape[1]].astype(np.float32)
    ph = 2 * np.pi * k * (xx * np.sin(a) + yy * np.cos(a))
    gm = g - cv2.GaussianBlur(g, (0, 0), period * 1.5)
    c = (gm * np.cos(ph)).mean() * 2; s = (gm * np.sin(ph)).mean() * 2
    return float(np.hypot(c, s))

def glow(g):
    """bright blobs (luma>=245, 300..80000 px, compact, outside the caption band y 1230..1430) -> radial MEAN luma profile (10 px bins, background annulus 350..450 px)."""
    H, W = g.shape
    m = (g >= 245).astype(np.uint8)
    n, lab, st, cen = cv2.connectedComponentsWithStats(m, connectivity=8)
    cand = []
    for i in range(1, n):
        x, y, w, h, a = st[i]
        if a < 300 or a > 80000 or x <= 2 or y <= 2 or x + w >= W - 2 or y + h >= H - 2: continue
        if max(w, h) > 3.5 * min(w, h): continue
        if 1230 <= cen[i][1] <= 1430: continue
        cand.append((a, i))
    out = []
    for a, i in sorted(cand, reverse=True)[:6]:
        cx, cy = cen[i]; r0 = np.sqrt(a / np.pi)
        ymin, ymax, xmin, xmax = int(max(0, cy - 520)), int(min(H, cy + 520)), int(max(0, cx - 520)), int(min(W, cx + 520))
        sub = g[ymin:ymax, xmin:xmax]; Y, X = np.mgrid[ymin:ymax, xmin:xmax]
        d = np.hypot(X - cx, Y - cy) - r0
        other = (cv2.dilate((m[ymin:ymax, xmin:xmax]).astype(np.uint8), np.ones((9, 9), np.uint8)) > 0)   # any other bright pixel (incl. itself) is excluded
        valid = (d >= 0) & (d < 450) & ~other
        bi = (d[valid] // 10).astype(int)
        s_ = np.bincount(bi, weights=sub[valid], minlength=45); c_ = np.bincount(bi, minlength=45)
        prof = np.where(c_ > 60, s_ / np.maximum(c_, 1), np.nan)
        if np.isnan(prof[:5]).any() or (~np.isnan(prof[-10:])).sum() < 5: continue
        bgv = np.nanmean(prof[-10:]); p0 = np.nanmean(prof[:2]); ex = p0 - bgv
        if ex < 25: continue
        def rad(f):
            for k in range(len(prof)):
                if not np.isnan(prof[k]) and (prof[k] - bgv) < f * ex: return k * 10 + 5
            return float('nan')
        out.append(dict(cx=float(cx), cy=float(cy), r_blob=float(r0), excess=float(ex), r50=rad(0.5), r10=rad(0.1)))
    return out

def rims(im, S, C):
    out = []
    if C is None: return out
    g = S['g']
    for sh in C['shapes']:
        m = sh['mask']; dt = cv2.distanceTransform(m, cv2.DIST_L2, 5)
        ys, xs = np.nonzero(m)
        if len(ys) < 5000: continue
        cx, cy = xs.mean(), ys.mean(); ang = (np.degrees(np.arctan2(ys - cy, xs - cx)) + 360) % 360
        sec = (ang // 30).astype(int)
        best = None
        for s_ in range(12):
            sel = sec == s_
            d = dt[ys[sel], xs[sel]]; L = g[ys[sel], xs[sel]]
            if len(d) < 400: continue
            prof = np.array([np.median(L[(d >= a) & (d < a + 3)]) if ((d >= a) & (d < a + 3)).sum() > 15 else np.nan for a in range(2, 50, 3)])
            if np.isnan(prof).any(): continue
            plateau = np.median(prof[-6:]); ex = prof[0] - plateau
            if best is None or ex > best[0]: best = (ex, prof, plateau)
        if best:
            ex, prof, pl = best; w = float('nan')
            if ex >= 12:
                for k in range(len(prof)):
                    if prof[k] - pl < ex / 2: w = 2 + 3 * k; break
            out.append(dict(excess=float(ex), width=float(w), present=bool(ex >= 12), head_d=sh['d']))
    return out

def vignette(im):
    H, W = im.shape[:2]
    s = cv2.resize(im, (216, 384), interpolation=cv2.INTER_AREA)
    lin = (s.astype(np.float32) / 255.0) ** 2.2
    Y = lin @ np.array([0.114, 0.587, 0.299], np.float32)
    g = cv2.cvtColor(s, cv2.COLOR_BGR2GRAY).astype(np.float32)
    rng = cv2.dilate(g, np.ones((5, 5), np.uint8)) - cv2.erode(g, np.ones((5, 5), np.uint8))
    flat = (rng <= 4) & (g > 30) & (g < 245)
    flat = cv2.erode(flat.astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool)
    yy, xx = np.mgrid[:384, :216]; r2 = (((xx - 108) / 108.0) ** 2 + ((yy - 192) / 192.0) ** 2)
    lab = cv2.cvtColor(s, cv2.COLOR_BGR2LAB).reshape(-1, 3).astype(np.float32)
    idx = np.nonzero(flat.ravel())[0]
    if len(idx) < 3000: return None
    k = 5
    _, lbl, cen = cv2.kmeans(lab[idx], k, None, (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 20, 1.0), 2, cv2.KMEANS_PP_CENTERS)
    ks = []
    for c in range(k):
        sel = idx[lbl.ravel() == c]
        if len(sel) < 2500: continue
        rr = r2.ravel()[sel]; yv = Y.ravel()[sel]
        if rr.max() - rr.min() < 0.5 or yv.mean() < 0.02: continue
        A = np.column_stack([np.ones_like(rr), rr]); co, *_ = np.linalg.lstsq(A, yv, rcond=None)
        ks.append(dict(k=float(-co[1] / co[0]), y0=float(co[0]), n=int(len(sel)), L=float(cen[c][0] * 100 / 255)))
    return ks

def one(path):
    im = load(path)
    if im is None: return None
    g = cv2.cvtColor(im, cv2.COLOR_BGR2GRAY).astype(np.float32)
    st = stripes(g)
    if st['ratio'] > 25: st['contrast_amp'] = stripe_contrast(g, st['period'], st['wave_angle']); st['mean_luma'] = float(g.mean())
    S = inkmod.ink_strokes(im); _, shapes = inkmod.round_rings(im, S); C = dict(shapes=shapes)
    return dict(frame=os.path.basename(path), stripes=st, glow=glow(g), rim=rims(im, S, C), vig=vignette(im))

if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('inputs', nargs='+'); ap.add_argument('--out')
    a = ap.parse_args(); res = {}
    for p in a.inputs:
        fs = sorted(glob.glob(p + '/*.png')) if os.path.isdir(p) else [p]
        with Pool(4) as pool: rows = [r for r in pool.map(one, fs) if r]
        res[os.path.basename(p.rstrip('/'))] = rows
        print('==', p, len(rows), 'frames: stripe-frames', sum(r['stripes']['ratio'] > 25 for r in rows), 'glow blobs', sum(len(r['glow']) for r in rows), 'heads', sum(len(r['rim']) for r in rows))
    if a.out: json.dump(res, open(a.out, 'w'), indent=1)
