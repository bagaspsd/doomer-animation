"""inkmod.py - ink-stroke analysis shared by look_metrics.py and measure_*.py (needs numpy, cv2, scipy).
ink_strokes(bgr) -> dict with: g (luma), stroke (bool mask of thin dark strokes, dark FILLS removed), dt, ridge (bool), thick (per ridge pixel thickness, px),
  comp (label image of ridge comps), class maps: ring (round-shape outline), straight (long straight strokes)."""
import os
for _v in ("OMP_NUM_THREADS","OPENBLAS_NUM_THREADS","MKL_NUM_THREADS"): os.environ.setdefault(_v, "1")
import numpy as np, cv2
cv2.setNumThreads(1)
from scipy.spatial import cKDTree

MAXW = 32          # strokes thicker than this are fills (limb sticks are ~25 px)
OPEN_D = 36        # dark areas that survive an opening of this diameter are fills (hull, hair, night-sky) not strokes

def luma(img):
    return cv2.cvtColor(img, cv2.COLOR_BGR2GRAY).astype(np.float32)

def ink_strokes(img, dark_thr=75, contrast=22):
    g = luma(img)
    v = img.max(axis=2).astype(np.float32)          # ink is near-black in ALL channels (V<75); dark blue carpet/hull has a high max channel
    loc = cv2.GaussianBlur(v, (0, 0), 14)
    dark = ((v < dark_thr) & (v < loc - contrast)).astype(np.uint8)
    fills = cv2.morphologyEx(dark, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (OPEN_D, OPEN_D)))
    fills = cv2.dilate(fills, np.ones((5, 5), np.uint8))
    stroke = dark.astype(bool) & ~fills.astype(bool)
    st8 = stroke.astype(np.uint8)
    dt = cv2.distanceTransform(st8, cv2.DIST_L2, 5)
    ridge = (dt >= cv2.dilate(dt, np.ones((3, 3), np.uint8))) & (dt > 0.5)
    # local thickness: each ridge pixel gets 2*(radius of the largest inscribed disc that covers it) -> no spur artefacts
    lt = np.zeros_like(dt)
    ys, xs = np.nonzero(ridge)
    order = np.argsort(dt[ys, xs])
    for i in order:
        y, x = ys[i], xs[i]
        cv2.circle(lt, (int(x), int(y)), int(round(dt[y, x])), float(2 * dt[y, x] - 1), -1)
    lt = np.where(stroke, lt, 0)
    thick = np.zeros_like(dt); thick[ridge] = lt[ridge]
    ridge &= (thick > 0) & (thick <= MAXW)
    return dict(g=g, stroke=stroke, dt=dt, ridge=ridge, thick=thick)

def round_rings(img, S, ring=20):
    """closed, convex, roughly round non-ink regions (heads, clocks, lamp shades): returns ring mask = stroke pixels within `ring` px of their boundary."""
    H, W = S['g'].shape
    ink = cv2.morphologyEx(S['stroke'].astype(np.uint8), cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (13, 13)))
    inv = (1 - ink).astype(np.uint8)
    n, lab, stats, cen = cv2.connectedComponentsWithStats(inv, connectivity=4)
    ringmask = np.zeros((H, W), bool); shapes = []
    for i in range(1, n):
        x, y, w, h, a = stats[i]
        if a < 0.004 * H * W or a > 0.35 * H * W: continue
        if x <= 1 or y <= 1 or x + w >= W - 1 or y + h >= H - 1: continue
        m = (lab == i).astype(np.uint8)
        # leaks (neck, open hairline) glue the head to its surroundings: cut them with an opening, keep the biggest blob
        k = max(15, int(0.15 * min(w, h)) | 1)
        mo = cv2.morphologyEx(m, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k)))
        n2, l2, s2, _ = cv2.connectedComponentsWithStats(mo, connectivity=4)
        if n2 < 2: continue
        j = 1 + int(np.argmax(s2[1:, cv2.CC_STAT_AREA])); m = cv2.dilate((l2 == j).astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k)))
        m &= (lab == i).astype(np.uint8); a = int(m.sum())
        if a < 0.004 * H * W: continue
        cs, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        c = max(cs, key=cv2.contourArea)
        hull = cv2.convexHull(c)
        sol = cv2.contourArea(c) / max(cv2.contourArea(hull), 1)
        if sol < 0.95 or len(c) < 5: continue
        (cx, cy), (MA, ma), ang = cv2.fitEllipse(c)
        asp = min(MA, ma) / max(MA, ma)
        if asp < 0.6: continue
        if abs(np.pi * MA * ma / 4 - a) / a > 0.12: continue
        bd = cv2.dilate(m, np.ones((3, 3), np.uint8)) - cv2.erode(m, np.ones((3, 3), np.uint8))
        band = cv2.dilate(bd, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * ring + 1, 2 * ring + 1)))
        ringmask |= band.astype(bool)
        shapes.append(dict(cx=float(cx), cy=float(cy), d=float((MA + ma) / 2), area=int(a), mask=m))
    return ringmask & S['stroke'], shapes

def local_line_stats(pts, r=20, minn=6):
    """for each point: residual (px) from the PCA line of neighbours within r, and linearity (1 - minor/major variance)."""
    tr = cKDTree(pts)
    res = np.full(len(pts), np.nan); lin = np.full(len(pts), np.nan)
    for i, nb in enumerate(tr.query_ball_point(pts, r)):
        if len(nb) < minn: continue
        P = pts[nb] - pts[nb].mean(0)
        w, v = np.linalg.eigh(P.T @ P / len(nb))
        n = v[:, 0]
        res[i] = abs((pts[i] - pts[nb].mean(0)) @ n)
        lin[i] = 1 - w[0] / max(w[1], 1e-9)
    return res, lin

def classify(img, S=None):
    """per-ridge-pixel class: 'round' (outline of round closed shapes: heads/clocks), 'limb' (thick >= 16 elongated strokes), 'straight' (long straight, architecture/furniture edges), 'other'. returns dict of arrays (thickness per class) + wobble."""
    S = S or ink_strokes(img)
    ring, shapes = round_rings(img, S)
    ys, xs = np.nonzero(S['ridge'])
    if len(ys) < 60: return S, None
    pts = np.stack([xs, ys], 1).astype(np.float32)
    th = S['thick'][ys, xs]
    sub = np.arange(len(pts))
    if len(pts) > 40000: sub = np.random.default_rng(0).choice(len(pts), 40000, replace=False)
    res = np.full(len(pts), np.nan); lin = np.full(len(pts), np.nan)
    # compute on subsample positions but with full neighbour set
    tr = cKDTree(pts)
    for i in sub:
        nb = tr.query_ball_point(pts[i], 20)
        if len(nb) < 8: continue
        P = pts[nb] - pts[nb].mean(0)
        w, v = np.linalg.eigh(P.T @ P / len(nb))
        res[i] = abs((pts[i] - pts[nb].mean(0)) @ v[:, 0]); lin[i] = 1 - w[0] / max(w[1], 1e-9)
    inring = ring[ys, xs]
    cls = np.full(len(pts), 'other', dtype='<U8')
    cls[(lin > 0.985) & (res < 1.2)] = 'straight'
    cls[th >= 16] = 'limb'
    cls[inring] = 'round'
    return S, dict(pts=pts, th=th, res=res, lin=lin, cls=cls, shapes=shapes)

def ink_colour(img, S):
    """median BGR->RGB of ridge pixels whose thickness >= 3 (the core of the stroke)."""
    m = S['ridge'] & (S['thick'] >= 3)
    if m.sum() < 50: return None
    px = img[m]
    return [float(x) for x in np.median(px, 0)[::-1]]

def head_outline(img, shape, vthr=90, maxrun=40, step=5):
    """thickness + wobble of the ink ring around a closed round shape (head). March outward from the region boundary along the distance-transform normal,
    run length = consecutive near-black pixels (V<vthr) starting within 5 px of the boundary. Runs hitting maxrun are discarded (dark background).
    midline residual = radial position of the run centre minus a circular moving average (+-15 samples) -> hand-drawn wobble amplitude (px)."""
    m = shape['mask']
    v = img.max(axis=2).astype(np.float32)
    cs, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    c = max(cs, key=cv2.contourArea)[:, 0, :].astype(np.float32)
    c = c[::step]
    cen = c.mean(0)
    dist_out = cv2.distanceTransform(1 - m, cv2.DIST_L2, 5)
    gy, gx = np.gradient(cv2.GaussianBlur(dist_out, (0, 0), 3))
    runs = []; mids = []; idx = []
    H, W = v.shape
    for k, (x, y) in enumerate(c):
        nx, ny = gx[int(y), int(x)], gy[int(y), int(x)]
        n = np.hypot(nx, ny)
        if n < 1e-3: nx, ny = x - cen[0], y - cen[1]; n = np.hypot(nx, ny)
        nx, ny = nx / n, ny / n
        if ny > 0.35: continue                       # skip the lower part of the head (neck/body/limbs join there)
        prof = []
        for t in np.arange(-3, maxrun + 1, 0.5):
            xx, yy = x + nx * t, y + ny * t
            if not (0 <= xx < W - 1 and 0 <= yy < H - 1): prof = None; break
            prof.append(cv2.getRectSubPix(v, (1, 1), (float(xx), float(yy)))[0, 0])
        if prof is None: continue
        prof = np.array(prof); dark = prof < vthr
        if not dark[:11].any(): continue          # no ink within 5 px of the boundary
        s = int(np.argmax(dark[:11])); e = s
        while e < len(dark) and dark[e]: e += 1
        if e >= len(dark) - 1: continue
        runs.append((e - s) * 0.5); tm = ((s + e) / 2) * 0.5 - 3; mids.append((x + nx * tm, y + ny * tm)); idx.append(k)
    runs = np.array(runs); mids = np.array(mids)
    if len(runs) >= 20:
        d = mids - mids.mean(0); phi = np.arctan2(d[:, 1], d[:, 0]); rho = np.hypot(d[:, 0], d[:, 1])
    if len(runs) < 20: return None
    # wobble: residual of the midline radial offset after removing harmonics 0..HARM of the contour parameter (the head's own low-order shape);
    # what is left = hand-drawn wobble with wavelength < perimeter/(HARM+1)
    t = phi
    mids = rho
    HARM = 4
    A = np.column_stack([np.ones_like(t)] + [f(k * t) for k in range(1, HARM + 1) for f in (np.sin, np.cos)])
    coef, *_ = np.linalg.lstsq(A, mids, rcond=None)
    res = mids - A @ coef
    return dict(run=runs, wobble=np.asarray(res), n=len(runs), frac=len(runs) / len(c))
