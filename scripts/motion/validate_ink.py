#!/usr/bin/env python3
"""validate_ink.py : (1) synthetic ground truth for the ink-width / wobble estimators, (2) independent FWHM estimator vs the run-length estimator on real frames.
usage: validate_ink.py [FRAME_DIR ...]"""
import sys, os, glob
import numpy as np, cv2
sys.path.insert(0, os.path.dirname(__file__))
import inkmod

def synth_ring(w, wob_amp, bg, seed=0):
    rng = np.random.default_rng(seed)
    img = np.full((1920, 1080, 3), bg, np.uint8)
    cx, cy, R = 540, 900, 260
    th = np.linspace(0, 2 * np.pi, 720, endpoint=False)
    ph = rng.uniform(0, 6.28, 3)
    off = wob_amp * (np.sin(5 * th + ph[0]) * .6 + np.sin(11 * th + ph[1]) * .3 + np.sin(23 * th + ph[2]) * .1)
    pts = np.stack([cx + (R + off) * np.cos(th), cy + (R + off) * np.sin(th)], 1)
    # supersampled drawing for sub-pixel widths
    S = 4; big = cv2.resize(img, None, fx=S, fy=S, interpolation=cv2.INTER_NEAREST)
    cv2.polylines(big, [np.round(pts * S).astype(np.int32)], True, (28, 20, 34), int(round(w * S)), cv2.LINE_AA)
    img = cv2.resize(big, (1080, 1920), interpolation=cv2.INTER_AREA)
    img = cv2.GaussianBlur(img, (0, 0), 0.6)
    ok, enc = cv2.imencode('.jpg', img, [cv2.IMWRITE_JPEG_QUALITY, 88]); img = cv2.imdecode(enc, 1)
    # light fill inside
    return img

def synth_test():
    print('SYNTHETIC ring (known width w, wobble amplitude a: midline offset = a*(smooth random)); estimator -> run median / wobble rms')
    print(' w  wob  bg      est_med  est_p10 est_p90  wob_rms(true~)  detected')
    for bg in [(235, 232, 230), (120, 170, 110), (60, 130, 200)]:
        for w in [3, 5, 8, 10, 14, 20]:
            for a in [0, 2]:
                img = synth_ring(w, a, bg)
                # fill inside lighter so the closed region exists
                m = np.zeros(img.shape[:2], np.uint8); cv2.circle(m, (540, 900), 255 - w // 2 - 2, 255, -1)
                img[m > 0] = (245, 245, 245)
                S, C = inkmod.classify(img)
                if not C or not C['shapes']: print(f'{w:2d} {a:3d} {bg} not detected'); continue
                h = inkmod.head_outline(img, C['shapes'][0], maxrun=60)
                if not h: print(f'{w:2d} {a:3d} {bg} no run'); continue
                true_rms = a * np.sqrt(.6 ** 2 / 2 + .3 ** 2 / 2 + .1 ** 2 / 2)
                print(f'{w:2d} {a:3d} {str(bg):16s} {np.median(h["run"]):6.1f} {np.percentile(h["run"],10):6.1f} {np.percentile(h["run"],90):6.1f}   {np.sqrt((h["wobble"]**2).mean()):5.2f} (true {true_rms:4.2f})  ok')

def fwhm_estimate(img, shape, nmax=60):
    """independent estimator: half-maximum width of the dark dip of the luma profile along the outward normal (sub-pixel, linear interpolation)."""
    g = inkmod.luma(img); m = shape['mask']
    cs, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE); c = max(cs, key=cv2.contourArea)[:, 0, :].astype(np.float32)[::7]
    d = cv2.distanceTransform(1 - m, cv2.DIST_L2, 5); gy, gx = np.gradient(cv2.GaussianBlur(d, (0, 0), 3)); H, W = g.shape; out = []
    for x, y in c:
        n = np.hypot(gx[int(y), int(x)], gy[int(y), int(x)])
        if n < 1e-3: continue
        nx, ny = gx[int(y), int(x)] / n, gy[int(y), int(x)] / n
        if ny > 0.35: continue
        ts = np.arange(-4, 45, 0.5)
        xs, ys = x + nx * ts, y + ny * ts
        if xs.min() < 0 or ys.min() < 0 or xs.max() >= W - 1 or ys.max() >= H - 1: continue
        p = np.array([cv2.getRectSubPix(g, (1, 1), (float(a), float(b)))[0, 0] for a, b in zip(xs, ys)])
        i0 = int(np.argmin(p[:14]))                       # ink core near the boundary
        lo = p[i0]; hi = np.median(p[-12:]) if p[-12:].std() < 12 else np.nan   # fill/background beyond the ink must be flat
        inner = np.median(p[:2])
        hi2 = max(inner, hi) if not np.isnan(hi) else np.nan
        if np.isnan(hi2) or hi2 - lo < 60: continue
        half = (lo + hi2) / 2
        a = i0
        while a > 0 and p[a] < half: a -= 1
        b = i0
        while b < len(p) - 1 and p[b] < half: b += 1
        out.append((b - a) * 0.5)
    return np.array(out)

def real_test(dirs):
    print('REAL frames: run-length estimator (V<90) vs independent half-max FWHM, per-frame median over the head outline')
    A, B = [], []
    for d in dirs:
        for f in sorted(glob.glob(d + '/*.png')):
            img = cv2.imread(f); S, C = inkmod.classify(img)
            for sh in (C['shapes'] if C else []):
                h = inkmod.head_outline(img, sh); fw = fwhm_estimate(img, sh)
                if h and len(fw) > 15: A.append(np.median(h['run'])); B.append(np.median(fw))
    A, B = np.array(A), np.array(B)
    if len(A) > 3:
        print(f' heads compared: {len(A)}  corr {np.corrcoef(A, B)[0,1]:.3f}  mean(run-fwhm) {np.mean(A-B):+.2f} px  mean|diff| {np.mean(np.abs(A-B)):.2f} px   run med {np.median(A):.1f}  fwhm med {np.median(B):.1f}')

def stroke_fwhm_test(dirs, nframes=40, nsamp=120, seed=0):
    """independent check of inkmod local thickness on REAL frames: for random ridge pixels (thickness >= 2) measure the half-maximum width of the luma dip along the local normal
    (bilinear profile +-30 px, baseline = median of the two flanks 12..30 px away, requires flank contrast >= 50) and compare with the ridge local-thickness value.
    Returns per-class arrays (ridge, fwhm)."""
    from collections import defaultdict
    rng = np.random.default_rng(seed); out = defaultdict(lambda: ([], []))
    for d in dirs:
        fs = sorted(glob.glob(d + '/*.png'))[:nframes]
        for f in fs:
            img = cv2.imread(f); S, C = inkmod.classify(img)
            if C is None: continue
            g = S['g']; H, W = g.shape; pts, th, cls = C['pts'], C['th'], C['cls']
            ok = np.nonzero(th >= 2)[0]
            if len(ok) < 30: continue
            for i in rng.choice(ok, min(nsamp, len(ok)), replace=False):
                x, y = pts[i]
                nb = np.nonzero(np.hypot(pts[:, 0] - x, pts[:, 1] - y) < 12)[0]
                if len(nb) < 6: continue
                P = pts[nb] - pts[nb].mean(0); w, v = np.linalg.eigh(P.T @ P / len(nb)); n = v[:, 0]
                ts = np.arange(-30, 30.5, 0.5); xs, ys = x + n[0] * ts, y + n[1] * ts
                if xs.min() < 0 or ys.min() < 0 or xs.max() >= W - 1 or ys.max() >= H - 1: continue
                p = np.array([cv2.getRectSubPix(g, (1, 1), (float(a), float(b)))[0, 0] for a, b in zip(xs, ys)])
                lo = p[56:65].min() if len(p) > 65 else p.min(); c = len(p) // 2
                core = p[c - 12:c + 13].min(); fl, fr = np.median(p[:36 - 12 + 0][:36]), np.median(p[-36:])
                if abs(fl - fr) > 40: continue
                base = (fl + fr) / 2
                if base - core < 50: continue
                half = (base + core) / 2
                a = c - 12 + int(np.argmin(p[c - 12:c + 13])); b = a
                while a > 0 and p[a] < half: a -= 1
                while b < len(p) - 1 and p[b] < half: b += 1
                out[cls[i]][0].append(float(th[i])); out[cls[i]][1].append((b - a) * 0.5)
    print('STROKE-WIDTH check, ridge local thickness vs independent half-max width (real frames, %d dirs):' % len(dirs))
    for c, (a, b) in out.items():
        a, b = np.array(a), np.array(b)
        if len(a) > 20: print(f'  {c:9s} n={len(a):5d} corr {np.corrcoef(a, b)[0,1]:.3f}  mean(ridge-fwhm) {np.mean(a-b):+.2f} px  median|diff| {np.median(np.abs(a-b)):.2f} px  ridge med {np.median(a):.1f}  fwhm med {np.median(b):.1f}')
    return out

if __name__ == '__main__':
    if len(sys.argv) > 1 and sys.argv[1] == '--strokes':
        for d in sys.argv[2:]: stroke_fwhm_test([d])
    else:
        synth_test()
        if len(sys.argv) > 1: real_test(sys.argv[1:])

