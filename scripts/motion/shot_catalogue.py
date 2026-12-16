#!/usr/bin/env python3
"""
shot_catalogue.py - regenerate a shot list + camera statistics from ANY mp4.

    python3 shot_catalogue.py clip.mp4 --out shots_clip.json [--strips DIR] [--md catalogue.md]
                              [--overrides ov.json] [--name NAME] [--compare other.json ...]

Needs: python3, numpy, opencv (cv2), ffmpeg/ffprobe on PATH.
    (cv2 is not in the system python: use the venv  /home/user/ws/r13/venv/bin/python
     or  python3 -m venv v && v/bin/pip install opencv-python-headless numpy)

What it measures (all numbers are for a 1080-wide frame: px = 1080-wide pixels, W = frame width):
  1. per frame pair: LK feature tracks (forward/back checked), RANSAC similarity fits for
     ALL features, BACKGROUND ring (outer region) and FOREGROUND ellipse (centre region);
     compensated residual, colour-histogram jump, tracked fraction.
  2. transitions: hard cut / whip-cut / dissolve (linear-blend test, with measured duration) /
     fade-through-white|black (luminance) -- see classify_events().
  3. per shot: cumulative zoom (scale), translation, roll of the background and foreground layers,
     parallax between the layers (proves a real 3D move vs. pan/zoom), move segmentation
     (start, length, extent, peak speed, ease profile), micro-drift / handheld amplitude,
     sharpness of centre vs ring (depth-of-field / rack-focus behaviour).
  4. statistics: static vs moving share, moves per 10 s, move length/speed/extent, transition
     counts, shot-length histogram.

Sign convention (image-content motion): scale>1 = content grows = camera pushes in / zooms in;
tx>0 = content moves RIGHT (camera pans/trucks LEFT); ty>0 = content moves DOWN (camera tilts UP /
cranes up).  Translation is the motion of the frame centre under the fitted similarity.
"""
import argparse, json, os, subprocess, sys, math
from multiprocessing import Pool
import numpy as np
import cv2

DW, DH = 270, 480          # analysis resolution (all inputs are 9:16)
K = 1080.0 / DW            # analysis px -> 1080-wide px
CORNER = 0.5 * math.hypot(1080, 1920)   # px of image-corner displacement per unit log-scale

# ----------------------------------------------------------------------------- thresholds
TH = dict(
    move_edge_speed=3.0,     # px@1080 per frame of "image edge speed" (translation + zoom*CORNER) = 90 px/s
    move_min_frames=5,       # shorter segments are not moves
    move_merge_gap=4,
    whip_trans=60.0,         # px@1080/frame peak TRANSLATION speed (smoothed) that makes a move a whip (>= 1800 px/s)
    whip_peak=70.0,          # edge speed near a cut that marks it as cut-into-motion
    static_total=0.03,       # |log scale| below and translation below -> no net camera change
    static_trans_px=12.0,
    dissolve_dab=18.0, dissolve_q=0.55, dissolve_m=6,
    parallax_min_move=40.0,  # px@1080 of background travel before parallax ratio is trusted
)

# ----------------------------------------------------------------------------- IO
def probe(path):
    r = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries',
                        'stream=width,height,r_frame_rate,duration', '-of', 'json', path],
                       capture_output=True, text=True)
    s = json.loads(r.stdout)['streams'][0]
    n, d = s['r_frame_rate'].split('/')
    return dict(width=int(s['width']), height=int(s['height']), fps=float(n) / float(d),
                duration=float(s.get('duration') or 0))

def decode(path, w=DW, h=DH):
    cmd = ['ffmpeg', '-v', 'error', '-i', path, '-vf', f'fps=30,scale={w}:{h}:flags=area',
           '-pix_fmt', 'bgr24', '-f', 'rawvideo', '-']
    r = subprocess.run(cmd, capture_output=True)
    return np.frombuffer(r.stdout, np.uint8).reshape(-1, h, w, 3)

# ----------------------------------------------------------------------------- per-pair measurement
_G = {}

def _regions():
    yy, xx = np.mgrid[0:DH, 0:DW]
    fg = (((xx - DW / 2) / (DW * 0.28)) ** 2 + ((yy - DH / 2) / (DH * 0.28)) ** 2) < 1
    bg = ~((((xx - DW / 2) / (DW * 0.42)) ** 2 + ((yy - DH / 2) / (DH * 0.42)) ** 2) < 1)
    top = yy < DH * 0.30
    bot = yy > DH * 0.70
    return {'all': np.ones((DH, DW), bool), 'fg': fg, 'bg': bg, 'top': top, 'bot': bot}

def hsv_hist(bgr):
    hsv = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV)
    h = cv2.calcHist([hsv], [0, 1, 2], None, [12, 4, 4], [0, 180, 0, 256, 0, 256]).ravel()
    return h / (h.sum() + 1e-9)

def _fit(p0, p1, thr=1.5):
    if len(p0) < 6:
        return None
    M, inl = cv2.estimateAffinePartial2D(p0, p1, method=cv2.RANSAC, ransacReprojThreshold=thr, maxIters=300)
    if M is None:
        return None
    return M, int(inl.sum()), len(p0)

def _stz(M):
    a, b = M[0, 0], M[1, 0]
    c = M @ np.array([DW / 2, DH / 2, 1.0])
    return float(math.hypot(a, b)), float(math.atan2(b, a)), float(c[0] - DW / 2), float(c[1] - DH / 2)

def pair_metrics(i):
    fr = _G['gray']; reg = _G['reg']
    g0, g1 = fr[i - 1], fr[i]
    h0, h1 = _G['hist'][i - 1], _G['hist'][i]
    out = {}
    pts = cv2.goodFeaturesToTrack(g0, 400, 0.01, 6)
    p0 = np.zeros((0, 2), np.float32); p1 = p0; okf = 0.0
    crit = (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 30, 0.01)
    if pts is not None and len(pts) >= 8:
        pts = pts.reshape(-1, 1, 2)
        nxt, st, _ = cv2.calcOpticalFlowPyrLK(g0, g1, pts, None, winSize=(25, 25), maxLevel=4, criteria=crit)
        back, st2, _ = cv2.calcOpticalFlowPyrLK(g1, g0, nxt, None, winSize=(25, 25), maxLevel=4, criteria=crit)
        fb = np.linalg.norm((back - pts).reshape(-1, 2), axis=1)
        good = (st.ravel() == 1) & (st2.ravel() == 1) & (fb < 1.0)
        okf = float(good.mean())
        p0 = pts.reshape(-1, 2)[good]; p1 = nxt.reshape(-1, 2)[good]
    out['ok'] = okf
    for name, mask in reg.items():
        f = None
        if len(p0):
            m = mask[np.clip(p0[:, 1].astype(int), 0, DH - 1), np.clip(p0[:, 0].astype(int), 0, DW - 1)]
            if m.sum() >= 6:
                f = _fit(p0[m], p1[m])
        if f is None:
            out[name] = None
        else:
            s, th, tx, ty = _stz(f[0])
            out[name] = (s, th, tx * K, ty * K, f[1], f[2])
        if name == 'all' and f is not None:
            M = f[0]
            warped = cv2.warpAffine(g0, M, (DW, DH), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
            a = cv2.GaussianBlur(warped, (0, 0), 1.5).astype(np.float32)
            b = cv2.GaussianBlur(g1, (0, 0), 1.5).astype(np.float32)
            out['cr'] = float(np.abs(a - b).mean())
    if 'cr' not in out:
        a = cv2.GaussianBlur(g0, (0, 0), 1.5).astype(np.float32); b = cv2.GaussianBlur(g1, (0, 0), 1.5).astype(np.float32)
        out['cr'] = float(np.abs(a - b).mean())
    out['hl'] = float(0.5 * np.abs(h0 - h1).sum())
    (dx, dy), resp = cv2.phaseCorrelate(np.float32(g0), np.float32(g1), _G['win'])
    out['pc'] = (float(dx * K), float(dy * K), float(resp))
    return out

def measure_pairs(frames):
    gray = [cv2.cvtColor(f, cv2.COLOR_BGR2GRAY) for f in frames]
    _G['gray'] = gray; _G['reg'] = _regions()
    _G['hist'] = [hsv_hist(f) for f in frames]
    _G['win'] = cv2.createHanningWindow((DW, DH), cv2.CV_32F)
    idx = list(range(1, len(frames)))
    try:
        with Pool(min(4, os.cpu_count() or 1)) as p:     # fork: _G shared copy-on-write
            res = p.map(pair_metrics, idx, chunksize=32)
    except Exception:
        res = [pair_metrics(i) for i in idx]
    return res   # res[j] is the pair (j, j+1)

# ----------------------------------------------------------------------------- per-frame appearance series
def appearance_series(frames):
    lum, shc, shr = [], [], []
    yy, xx = np.mgrid[0:DH, 0:DW]
    cen = (np.abs(xx - DW / 2) < DW * 0.25) & (np.abs(yy - DH / 2) < DH * 0.25)
    ring = ~((np.abs(xx - DW / 2) < DW * 0.40) & (np.abs(yy - DH / 2) < DH * 0.40))
    for f in frames:
        g = cv2.cvtColor(f, cv2.COLOR_BGR2GRAY)
        lum.append(float(g.mean()))
        lap = cv2.Laplacian(cv2.GaussianBlur(g, (0, 0), 0.8), cv2.CV_32F)
        shc.append(float(lap[cen].var())); shr.append(float(lap[ring].var()))
    return np.array(lum), np.array(shc), np.array(shr)

def dissolve_scores(frames, m):
    g = np.stack([cv2.GaussianBlur(cv2.cvtColor(cv2.resize(f, (90, 160), interpolation=cv2.INTER_AREA),
                  cv2.COLOR_BGR2GRAY), (0, 0), 1.2) for f in frames]).astype(np.float32)
    N = len(g); out = np.zeros((N, 3), np.float32)
    for i in range(m, N - m):
        A = g[i - m]; B = g[i + m]; X = g[i]; d = B - A; den = float((d * d).sum())
        if den < 1e-3:
            continue
        al = float(np.clip(((X - A) * d).sum() / den, 0, 1))
        res = float(np.abs(X - A - al * d).mean())
        out[i] = (np.abs(d).mean(), al, res / max(1e-3, min(np.abs(X - A).mean(), np.abs(X - B).mean())))
    return out, g

def refine_dissolve(g, a, b, m=6):
    """Duration/midpoint of a dissolve whose centre frames are a..b: fit alpha ramp between
    A=frame[a-m] and B=frame[b+m]."""
    N = len(g)
    ia, ib = max(0, a - m), min(N - 1, b + m)
    A, B = g[ia], g[ib]; d = B - A; den = float((d * d).sum()) + 1e-6
    ts, als = [], []
    for i in range(max(0, a - 5), min(N, b + 6)):
        al = float(np.clip(((g[i] - A) * d).sum() / den, 0, 1.2))
        ts.append(i); als.append(al)
    ts = np.array(ts, float); als = np.array(als)
    sel = (als > 0.08) & (als < 0.92)
    if sel.sum() >= 2:
        sl, ic = np.polyfit(ts[sel], als[sel], 1)
        if sl > 1e-3:
            return float(1.0 / sl), float((0.5 - ic) / sl)     # duration (frames), mid frame
    return float(b - a + 3), 0.5 * (a + b)

# ----------------------------------------------------------------------------- transition events
def _gray90(frames):
    return np.stack([cv2.GaussianBlur(cv2.cvtColor(cv2.resize(f, (90, 160), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY), (0, 0), 1.0)
                     for f in frames]).astype(np.float32)

def _shift(img, dx, dy):
    return cv2.warpAffine(img, np.float32([[1, 0, dx], [0, 1, dy]]), (img.shape[1], img.shape[0]), borderMode=cv2.BORDER_REPLICATE)

def aligned_blend_events(g, m=6):
    """Dissolve under (small) camera motion: frame X is tested as (1-a)*A' + a*B' where A'/B' are the frames
    X+-m shifted onto X by phase correlation. Returns list of (first, last) centre-frame runs."""
    N = len(g); H, W = g.shape[1:]
    win = cv2.createHanningWindow((W, H), cv2.CV_32F)
    cand = []
    for i in range(m, N - m):
        A, B, X = g[i - m], g[i + m], g[i]
        (ax, ay), _ = cv2.phaseCorrelate(X, A, win); (bx, by), _ = cv2.phaseCorrelate(X, B, win)
        As = _shift(A, -float(np.clip(ax, -12, 12)), -float(np.clip(ay, -12, 12)))
        Bs = _shift(B, -float(np.clip(bx, -12, 12)), -float(np.clip(by, -12, 12)))
        d = Bs - As; den = float((d * d).sum())
        if den < 1e-3: continue
        al = float(np.clip(((X - As) * d).sum() / den, 0, 1))
        res = float(np.abs(X - As - al * d).mean())
        q = res / max(1e-3, min(np.abs(X - As).mean(), np.abs(X - Bs).mean()))
        if np.abs(d).mean() > 14 and 0.2 < al < 0.8 and q < 0.6: cand.append(i)
    runs = []
    for i in cand:
        if runs and i - runs[-1][-1] <= 3: runs[-1].append(i)
        else: runs.append([i])
    return [(r[0], r[-1]) for r in runs if len(r) >= 2]

def _edge_corr_idx(g, i, j):
    def em(x):
        gx = cv2.Sobel(x, cv2.CV_32F, 1, 0); gy = cv2.Sobel(x, cv2.CV_32F, 0, 1)
        return cv2.GaussianBlur(np.hypot(gx, gy), (0, 0), 2.0).ravel()
    a, b = em(g[i]), em(g[j]); a = a - a.mean(); b = b - b.mean()
    return float((a * b).sum() / (np.linalg.norm(a) * np.linalg.norm(b) + 1e-6))

def structural_change_candidates(frames, g, m=8):
    """Scene replaced between t-m and t+m without a clean blend (moving/match dissolves, prop-wipes, occlusion
    wipes): outer-ring colour distribution changes by > 0.5 while edge structure decorrelates (< 0.35) and the
    change is spread (no single frame carries > 60%). Medium confidence: precision ~65% on the references."""
    N = len(g)
    yy, xx = np.mgrid[0:160, 0:90]
    ring = ((~((np.abs(xx - 45) < 45 * 0.55) & (np.abs(yy - 80) < 80 * 0.45))).astype(np.uint8)) * 255
    H = []
    for f in frames:
        hsv = cv2.cvtColor(cv2.resize(f, (90, 160), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2HSV)
        h = cv2.calcHist([hsv], [0, 1, 2], ring, [12, 4, 4], [0, 180, 0, 256, 0, 256]).ravel(); H.append(h / (h.sum() + 1e-9))
    H = np.array(H); d = 0.5 * np.abs(H[1:] - H[:-1]).sum(1)
    sc = np.zeros(N)
    for c in range(m, N - m):
        tot = 0.5 * np.abs(H[c - m] - H[c + m]).sum(); mx = d[c - m:c + m].max()
        if tot > 0.5 and mx < 0.6 * tot + 0.1:
            ec = _edge_corr_idx(g, c - m, c + m)
            if ec < 0.35: sc[c] = tot - ec
    out = []
    for c in np.argsort(-sc):
        if sc[c] <= 0: break
        if all(abs(c - o) > 10 for o in out): out.append(int(c))
    return sorted(out)

def find_events(P, lum, dis, g90, fps, frames=None):
    """Return list of dict(kind, f0, f1, mid, dur_frames). `mid` = first frame of the new shot (hard) or
    the mid-transition frame (dissolve/fade)."""
    n = len(P) + 1
    cr = np.array([p['cr'] for p in P]); ok = np.array([p['ok'] for p in P]); hl = np.array([p['hl'] for p in P])
    def group(c, gap):
        ev = []
        for i in c:
            if ev and i - ev[-1][-1] <= gap: ev[-1].append(i)
            else: ev.append([i])
        return ev
    dcand = [i for i in range(len(dis)) if dis[i, 0] > TH['dissolve_dab'] and 0.2 < dis[i, 1] < 0.8 and dis[i, 2] < TH['dissolve_q']]
    dev = [e for e in group(dcand, 3) if len(e) >= 2]
    events = []
    for e in dev:
        dur, mid = refine_dissolve(g90, e[0], e[-1], TH['dissolve_m'])
        events.append(dict(kind='dissolve', f0=int(round(mid - dur / 2)), f1=int(round(mid + dur / 2)), mid=float(mid), dur_frames=float(dur)))
    # dissolves under camera motion (aligned blend) -- high confidence
    for (a0, b0) in aligned_blend_events(g90, TH['dissolve_m']):
        if not any(abs(ev['mid'] - 0.5 * (a0 + b0)) <= 6 for ev in events):
            dur, mid = refine_dissolve(g90, a0, b0, TH['dissolve_m'])
            events.append(dict(kind='dissolve', f0=int(round(mid - dur / 2)), f1=int(round(mid + dur / 2)), mid=float(mid), dur_frames=float(dur), conf='high'))
    hard = [i for i in range(len(P)) if (ok[i] < 0.4 and cr[i] > 9) or cr[i] > 25 or (hl[i] > 0.28 and cr[i] > 9)]
    for e in group(hard, 6):
        a, b = e[0] + 1, e[-1] + 1       # a = first frame of the new content (pair index +1)
        if any(ev['f0'] - 6 <= b and a <= ev['f1'] + 6 for ev in events if ev['kind'] == 'dissolve'):
            continue
        events.append(dict(kind='hard?', f0=a, f1=b, mid=float(a), dur_frames=float(b - a + 1), _cr=float(cr[e].max()), _ok=float(ok[e].min()), _hl=float(hl[e].max())))
    if frames is not None and TH.get('structural', True):
        for c in structural_change_candidates(frames, g90):
            if not any(abs(ev['mid'] - c) <= 7 for ev in events):
                events.append(dict(kind='scene-change?', f0=c - 4, f1=c + 4, mid=float(c), dur_frames=8.0, conf='medium', _ok=1.0, _cr=0.0, _hl=0.0))
    events.sort(key=lambda x: x['mid'])
    return events

def _edge_corr(g, ia, ib):
    def em(x):
        gx = cv2.Sobel(x, cv2.CV_32F, 1, 0); gy = cv2.Sobel(x, cv2.CV_32F, 0, 1)
        return cv2.GaussianBlur(np.hypot(gx, gy), (0, 0), 2.0).ravel()
    a, b = em(g[ia]), em(g[ib])
    a = a - a.mean(); b = b - b.mean()
    return float((a * b).sum() / (np.linalg.norm(a) * np.linalg.norm(b) + 1e-6))

def classify_events(events, P, lum, fps, g90=None):
    """kinds: dissolve | dissolve-same-layout (light/colour/expression change, same geometry) | fade-white |
    fade-black | cut | whip-cut (cut hidden in >=60 px/frame translation) | wipe-or-occlusion (>=4 frames of
    lost tracking, no blend) ; non-transitions (prop motion, fast zoom) are dropped."""
    out = []
    ok = np.array([p['ok'] for p in P])
    for ev in events:
        a, b = ev['f0'], ev['f1']
        lo, hi = max(0, a - 6), min(len(lum) - 1, b + 6)
        seg = lum[lo:hi + 1]
        ev['lum_min'] = float(seg.min()); ev['lum_max'] = float(seg.max())
        sp = []; tsp = []
        for j in range(max(0, a - 5), min(len(P), b + 5)):
            f = P[j]['all']
            if f is not None and f[4] >= 8:
                sp.append(math.hypot(f[2], f[3]) + CORNER * abs(math.log(max(f[0], 1e-3)))); tsp.append(math.hypot(f[2], f[3]))
        ev['edge_speed_near'] = float(np.max(sp)) if sp else 0.0
        ev['trans_speed_near'] = float(np.max(tsp)) if tsp else 0.0
        ev['n_lost'] = int((ok[max(0, a - 4):min(len(ok), b + 4)] < 0.65).sum())
        if g90 is not None and ev['kind'] == 'dissolve':
            ec = _edge_corr(g90, max(0, a - TH['dissolve_m']), min(len(g90) - 1, b + TH['dissolve_m']))
            ev['edge_corr_ends'] = round(ec, 2)
            if ec > 0.8: ev['kind'] = 'dissolve-same-layout'
        white = ev['lum_max'] > 235 and ev['lum_max'] - min(lum[lo], lum[hi]) > 20
        black = ev['lum_min'] < 18 and min(lum[lo], lum[hi]) - ev['lum_min'] > 20
        if ev['kind'] == 'scene-change?':
            out.append(ev); continue
        if ev['kind'].startswith('dissolve'):
            if white and ev['kind'] == 'dissolve': ev['kind'] = 'fade-white'
            elif black and ev['kind'] == 'dissolve': ev['kind'] = 'fade-black'
            out.append(ev); continue
        # hard? candidates
        if ev['_ok'] >= 0.5 and not white:        # tracking survived: fast move / prop motion, not a transition
            continue
        if white: ev['kind'] = 'fade-white'
        elif black: ev['kind'] = 'fade-black'
        elif ev['n_lost'] >= 4: ev['kind'] = 'wipe-or-occlusion'
        elif g90 is not None and ev['n_lost'] >= 2 and _edge_corr_idx(g90, max(0, a - 8), min(len(g90) - 1, b + 8)) < 0.4:
            ev['kind'] = 'wipe-or-occlusion'          # tracking lost AND the scene before/after differs: prop-wipe / occlusion
        elif ev['_hl'] < 0.2 and ev['_cr'] < 25: continue            # colours unchanged: prop/character motion
        elif ev['trans_speed_near'] >= TH['whip_trans']: ev['kind'] = 'whip-cut'
        else: ev['kind'] = 'cut'
        out.append(ev)
    return out

# ----------------------------------------------------------------------------- per-shot motion
def smooth(x, n):
    if n <= 1 or len(x) < n: return x.copy()
    k = np.ones(n) / n
    xp = np.pad(x, (n // 2, n - 1 - n // 2), mode='edge')
    return np.convolve(xp, k, mode='valid')

def layer_series(P, key, fallback='all'):
    """arrays (N-1,) of log-scale, roll, tx, ty (px@1080) for a layer; gaps filled from the global fit/phase corr."""
    n = len(P)
    ls = np.zeros(n); th = np.zeros(n); tx = np.zeros(n); ty = np.zeros(n); q = np.zeros(n, int)  # q 0=gap 1=ok
    for j, p in enumerate(P):
        f = p[key]
        if f is None or f[4] < 6:
            f = p[fallback] if (p[fallback] is not None and p[fallback][4] >= 8) else None
            if f is not None: q[j] = 2   # borrowed from global fit
        else:
            q[j] = 1
        if f is None:
            pc = p['pc']
            if pc[2] > 0.3: tx[j], ty[j] = pc[0], pc[1]; q[j] = 3
            continue
        ls[j] = math.log(max(f[0], 1e-3)); th[j] = f[1]; tx[j] = f[2]; ty[j] = f[3]
    return ls, th, tx, ty, q

def edge_speed(ls, tx, ty):
    return np.hypot(tx, ty) + CORNER * np.abs(ls)

def segment_moves(sp, fps):
    """sp: edge speed per pair. returns list of (a,b) pair index ranges (inclusive)."""
    s = smooth(sp, 3)
    act = s > TH['move_edge_speed']
    segs = []; i = 0; n = len(act)
    while i < n:
        if act[i]:
            j = i
            while j + 1 < n and act[j + 1]: j += 1
            segs.append([i, j]); i = j + 1
        else: i += 1
    merged = []
    for sgm in segs:
        if merged and sgm[0] - merged[-1][1] <= TH['move_merge_gap']: merged[-1][1] = sgm[1]
        else: merged.append(sgm)
    return [(a, b) for a, b in merged if b - a + 1 >= TH['move_min_frames']]

def classify_move(lay, sp, a, b):
    """lay: dict layer -> (ls, th, tx, ty) arrays over the shot. Classification uses the dominant ('all') layer;
    parallax uses the TOP band (far: walls/sky/horizon) versus the BOTTOM band (near: floor/ground)."""
    ls, th, tx, ty = lay['all']
    sl = ls[a:b + 1].sum(); sth = th[a:b + 1].sum()
    stx = tx[a:b + 1].sum(); sty = ty[a:b + 1].sum()
    T = math.hypot(stx, sty); Z = abs(sl) * CORNER
    ptrans = float(smooth(np.hypot(tx, ty), 3)[a:b + 1].max())
    pzoom = float(smooth(np.abs(ls), 3)[a:b + 1].max())
    mtrans = float(np.hypot(tx, ty)[a:b + 1].mean()); mzoom = float(np.abs(ls)[a:b + 1].mean())
    out = {}
    for k in ('top', 'bot', 'fg'):
        l2, _, x2, y2 = lay[k]
        out[k] = (float(l2[a:b + 1].sum()), float(x2[a:b + 1].sum()), float(y2[a:b + 1].sum()))
    (lt, xt, yt), (lb, xb, yb) = out['top'], out['bot']
    big = max(math.hypot(xt, yt), math.hypot(xb, yb), 1e-6)
    par_t = math.hypot(xt - xb, yt - yb) / big if big > TH['parallax_min_move'] else 0.0
    par_s = abs(lt - lb) * CORNER / max(abs(lt), abs(lb), 1e-3) / CORNER if max(abs(lt), abs(lb)) * CORNER > TH['parallax_min_move'] else 0.0
    parallax = max(par_t, par_s)
    # opposite horizontal motion of far vs near layer while the centre stays => orbit/arc
    orbit = (xt * xb < 0 and min(abs(xt), abs(xb)) > 0.25 * TH['parallax_min_move'] * 2)
    if ptrans >= TH['whip_trans']:
        base = 'whip'
    elif orbit and parallax > 0.8:
        base = 'orbit/arc'
    elif Z > 1.2 * T:
        base = 'push-in' if sl > 0 else 'pull-out'
    elif T >= Z:
        ax = abs(stx); ay = abs(sty)
        if ay > 1.8 * ax: base = 'tilt/crane up' if sty > 0 else 'tilt/crane down'
        elif ax > 1.8 * ay: base = 'pan/truck left' if stx > 0 else 'pan/truck right'   # content right => camera left
        else: base = 'diagonal'
    else: base = 'mixed'
    if abs(sth) > math.radians(3) and base not in ('whip',):
        base += '+roll'
    ext = dict(extent_trans_px=round(T, 1), extent_logscale=round(float(sl), 4), extent_zoom_px=round(Z, 1),
               dx_px=round(float(stx), 1), dy_px=round(float(sty), 1), roll_deg=round(math.degrees(sth), 2),
               peak_trans_px_per_s=round(ptrans * 30, 0), peak_trans_pctW_per_frame=round(ptrans / 10.8, 2), peak_zoom_pct_per_frame=round(pzoom * 100, 2), mean_trans_pctW_per_frame=round(mtrans / 10.8, 2), mean_zoom_pct_per_frame=round(mzoom * 100, 2), parallax_ratio=round(float(parallax), 2),
               top_layer=dict(logscale=round(lt, 3), dx=round(xt, 1), dy=round(yt, 1)),
               bottom_layer=dict(logscale=round(lb, 3), dx=round(xb, 1), dy=round(yb, 1)),
               centre_layer=dict(logscale=round(out['fg'][0], 3), dx=round(out['fg'][1], 1), dy=round(out['fg'][2], 1)))
    return base, ext

def ease_profile(sp, a, b):
    seg = smooth(sp[a:b + 1], 3)
    if len(seg) < 4: return 'n/a', 0.5
    k = int(np.argmax(seg)); pos = k / (len(seg) - 1)
    lab = 'ease-out (fast start, decelerates)' if pos < 0.35 else ('ease-in (accelerates, hard stop)' if pos > 0.65 else 'ease-in-out (bell)')
    return lab, round(pos, 2)

def jitter_px(tx, ty, ls, fps, move_mask=None):
    """high-passed position noise (px@1080) of a shot's background track (position minus 0.5 s moving
    mean), measured only on frames that are >5 frames away from any move segment. None if <10 frames."""
    if len(tx) < 12: return None
    px = np.cumsum(tx); py = np.cumsum(ty); pz = np.cumsum(ls) * CORNER
    n = int(round(fps * 0.5)) | 1
    hp = lambda x: x - smooth(x, n)
    r = np.sqrt(hp(px) ** 2 + hp(py) ** 2 + hp(pz) ** 2)
    keep = np.ones(len(r), bool)
    pad = n // 2
    keep[:pad] = False; keep[len(r) - pad:] = False
    if move_mask is not None:
        mm = move_mask.copy()
        for k in range(1, 6): mm[k:] |= move_mask[:-k]; mm[:-k] |= move_mask[k:]
        keep &= ~mm
    if keep.sum() < 10: return None
    return float(np.sqrt((r[keep] ** 2).mean()))

# ----------------------------------------------------------------------------- build shots
def build(path, name=None, overrides=None):
    info = probe(path); info['source_fps'] = info['fps']; info['fps'] = 30.0; fps = 30.0   # analysis always at 30 fps
    frames = decode(path)
    N = len(frames)
    P = measure_pairs(frames)
    lum, shc, shr = appearance_series(frames)
    dis, g90 = dissolve_scores(frames, TH['dissolve_m'])
    events = classify_events(find_events(P, lum, dis, g90, fps, frames), P, lum, fps, g90)
    ov = overrides or {}
    near = lambda e, f: abs(e['mid'] - f) <= 3
    if 'keep_events' in ov:    # reviewed mode: keep only the listed auto events (frames), everything else is dropped
        kept = []
        for f in ov['keep_events']:     # exactly one event per listed frame: the nearest, high-confidence first
            c = [e for e in events if abs(e['mid'] - f) <= 6]
            if c: kept.append(min(c, key=lambda e: (e.get('conf') == 'medium', abs(e['mid'] - f))))
        events = kept
    for f in ov.get('drop_events', []):
        events = [e for e in events if not near(e, f)]
    for a in ov.get('retype_events', []):
        for e in events:
            if near(e, a['frame']):
                e['kind'] = a['kind']; e['manual'] = True
                if 'dur' in a: e['dur_frames'] = float(a['dur'])
    for a in ov.get('add_events', []):
        d = float(a.get('dur', 1))
        ex = [e for e in events if abs(e['mid'] - a['frame']) <= 6]
        if ex:      # an automatic event is already there: take over its kind/extent (never two events for one transition)
            e = min(ex, key=lambda e: abs(e['mid'] - a['frame'])); e['kind'] = a.get('kind', 'cut'); e['dur_frames'] = d; e['mid'] = float(a['frame']); e['manual'] = True
            continue
        events.append(dict(kind=a.get('kind', 'cut'), f0=int(a['frame'] - d / 2), f1=int(a['frame'] + d / 2), mid=float(a['frame']), dur_frames=d, edge_speed_near=0.0, lum_min=0, lum_max=0, manual=True))
    events.sort(key=lambda e: e['mid'])

    # shot boundaries: mid of each event
    bounds = [0] + [int(round(e['mid'])) for e in events] + [N]
    shots = []
    for k in range(len(bounds) - 1):
        s, e = bounds[k], bounds[k + 1]
        if e - s < 3: continue
        tin = events[k - 1] if k > 0 else None
        tout = events[k] if k < len(events) else None
        shots.append(dict(index=len(shots), start_frame=s, end_frame=e, tin=tin, tout=tout))
    # layer series for the whole clip
    L = {key: layer_series(P, key) for key in ('bg', 'fg', 'all', 'top', 'bot')}
    out_shots = []
    for sh in shots:
        s, e = sh['start_frame'], sh['end_frame']
        # clean range: skip frames touched by the transitions
        c0 = s + (int(math.ceil(sh['tin']['dur_frames'] / 2)) + 1 if sh['tin'] and sh['tin']['kind'] != 'cut' else (1 if sh['tin'] else 0))
        c1 = e - (int(math.ceil(sh['tout']['dur_frames'] / 2)) + 1 if sh['tout'] and sh['tout']['kind'] != 'cut' else 1 if sh['tout'] else 0)
        # pair j connects frame j -> j+1; use pairs c0..c1-1
        a, b = c0, max(c0, c1 - 1)
        if b - a < 3: a, b = s, max(s + 3, e - 1)
        b = min(b, len(P) - 1)
        lay = {}
        for k in ('all', 'top', 'bot', 'fg'):
            l_, t_, x_, y_, q_ = [x[a:b + 1] for x in L[k]]
            lay[k] = (l_, t_, x_, y_)
            if k == 'all': qa = q_
        ls, th, tx, ty = lay['all']
        # activity = fastest of the dominant / top / bottom layers (a move may be visible in one only)
        sp = np.maximum.reduce([edge_speed(*[lay[k][i_] for i_ in (0, 2, 3)]) for k in ('all', 'top', 'bot')])
        segs = segment_moves(sp, fps)
        moves = []
        for (ma, mb) in segs:
            kind, ext = classify_move(lay, sp, ma, mb)
            ease, pk = ease_profile(sp, ma, mb)
            ext['peak_speed_px_per_s'] = round(float(sp[ma:mb + 1].max()) * fps, 0)
            ext['mean_speed_px_per_s'] = round(float(sp[ma:mb + 1].mean()) * fps, 0)
            moves.append(dict(type=kind, t_start=round((a + ma) / fps, 3), t_end=round((a + mb + 1) / fps, 3),
                              length_s=round((mb - ma + 1) / fps, 3), ease=ease, peak_pos=pk, **ext))
        cum = {k: (np.cumsum(v[0]), np.cumsum(v[2]), np.cumsum(v[3])) for k, v in lay.items()}
        cumls, cumx, cumy = cum['all']; cumr = np.cumsum(th)
        total_trans = float(math.hypot(cumx[-1], cumy[-1]))
        total_logs = float(cumls[-1])
        mmask = np.zeros(len(sp), bool)
        for (ma, mb) in segs: mmask[ma:mb + 1] = True
        net = 'static' if (not segs and abs(total_logs) < TH['static_total'] and total_trans < TH['static_trans_px']) else 'moved'
        jit = jitter_px(tx, ty, ls, fps, mmask)
        dur = (b - a + 1) / fps
        hold_frac = float(1 - mmask.mean())
        # slow creep measured on the frames that are NOT part of a move: median log-scale / s and px / s of the dominant layer
        qm = ~mmask
        creep_ls = float(np.median(ls[qm]) * fps) if qm.sum() > 6 else None
        creep_px = float(np.median(np.hypot(tx[qm], ty[qm])) * fps) if qm.sum() > 6 else None
        # lock of the centre region (follow): 1 - |centre motion| / |dominant motion| over move frames
        lock = None
        if segs:
            bgm = math.hypot(tx[mmask].sum(), ty[mmask].sum()); fgm = math.hypot(lay['fg'][2][mmask].sum(), lay['fg'][3][mmask].sum())
            if bgm > 40: lock = round(float(1 - fgm / bgm), 2)
        # sharpness / DoF
        fa, fb = max(0, c0), min(N - 1, c1)
        shp_c = float(np.median(shc[fa:fb + 1])); shp_r = float(np.median(shr[fa:fb + 1]))
        third = max(1, (fb - fa) // 3)
        r_first = float(np.median(shc[fa:fa + third]) / (np.median(shr[fa:fa + third]) + 1e-6))
        r_last = float(np.median(shc[fb - third:fb + 1]) / (np.median(shr[fb - third:fb + 1]) + 1e-6))
        rack = (max(r_first, r_last) / (min(r_first, r_last) + 1e-6)) > 3.0 and abs(total_logs) < 0.15
        # per-shot track at ~10 Hz (cumulative, relative to first clean frame)
        step = max(1, int(round(fps / 10)))
        track = [[round((a + i_) / fps, 3)] + [round(float(cum[k][m][i_]), 4 if m == 0 else 1) for k in ('all', 'top', 'bot', 'fg') for m in (0, 1, 2)]
                 for i_ in range(0, len(cumls), step)]
        def tr(ev):
            if ev is None: return None
            return dict(kind=ev['kind'], t=round(ev['mid'] / fps, 3), dur_s=round(ev['dur_frames'] / fps, 3), edge_speed_px_per_s=round(ev.get('edge_speed_near', 0) * fps, 0))
        out_shots.append(dict(
            index=sh['index'], start_frame=s, end_frame=e, start_s=round(s / fps, 3), end_s=round(e / fps, 3),
            dur_s=round((e - s) / fps, 3), transition_in=tr(sh['tin']), transition_out=tr(sh['tout']),
            analysed_range_s=[round(a / fps, 3), round((b + 1) / fps, 3)],
            net=net, total_logscale=round(total_logs, 4), total_zoom_factor=round(math.exp(total_logs), 3),
            total_trans_px=round(total_trans, 1), total_dx_px=round(float(cumx[-1]), 1), total_dy_px=round(float(cumy[-1]), 1),
            total_roll_deg=round(math.degrees(float(cumr[-1])), 2),
            layer_totals={k: dict(logscale=round(float(cum[k][0][-1]), 3), dx=round(float(cum[k][1][-1]), 1), dy=round(float(cum[k][2][-1]), 1)) for k in cum},
            hold_frac=round(hold_frac, 2), creep_logscale_per_s_on_hold_frames=(round(creep_ls, 4) if creep_ls is not None else None),
            creep_px_per_s_on_hold_frames=(round(creep_px, 1) if creep_px is not None else None),
            jitter_px_rms=(round(jit, 2) if jit is not None else None),
            fit_quality=dict(ok_frac=round(float((qa == 1).mean()), 2), gap_frac=round(float(((qa == 0) | (qa == 3)).mean()), 2)),
            moves=moves, n_moves=len(moves), fg_lock=lock,
            sharp_center=round(shp_c, 1), sharp_ring=round(shp_r, 1), sharp_ratio=round(shp_c / (shp_r + 1e-6), 2),
            sharp_ratio_first=round(r_first, 2), sharp_ratio_last=round(r_last, 2), rack_focus_suspect=bool(rack),
            track_t__all_logs_x_y__top_logs_x_y__bot_logs_x_y__centre_logs_x_y=track,
        ))
    # annotations (manual) merged by time
    for an in ov.get('annotations', []):
        t = an['t']
        for s in out_shots:
            if s['start_s'] <= t < s['end_s']:
                s['annotation'] = {k: v for k, v in an.items() if k != 't'}
    stats = compute_stats(out_shots, events, info, N)
    build.series = {k: np.array(v) for k, v in L.items()}   # per-frame layer series (ls, th, tx, ty, q) for shot_follow.py
    return dict(name=name or os.path.basename(path), file=path, info=info, n_frames=N, thresholds=TH,
                events=[{k: (round(v, 3) if isinstance(v, float) else v) for k, v in e.items()} for e in events],
                shots=out_shots, stats=stats)

# ----------------------------------------------------------------------------- statistics
def pct(a, q):
    return float(np.percentile(a, q)) if len(a) else 0.0

def compute_stats(shots, events, info, N):
    dur = N / info['fps']
    L = np.array([s['dur_s'] for s in shots])
    st = {}
    st['duration_s'] = round(dur, 2); st['n_shots'] = len(shots)
    st['shots_per_10s'] = round(len(shots) / dur * 10, 2)
    st['shot_len_s'] = dict(mean=round(float(L.mean()), 2), median=round(float(np.median(L)), 2), p10=round(pct(L, 10), 2), p90=round(pct(L, 90), 2), min=round(float(L.min()), 2), max=round(float(L.max()), 2))
    bins = [0, 0.5, 1, 1.5, 2, 3, 4, 6, 10, 100]
    h, _ = np.histogram(L, bins=bins)
    st['shot_len_hist'] = {f'{bins[i]}-{bins[i + 1]}s': int(h[i]) for i in range(len(h))}
    nm = [s for s in shots if s['n_moves'] > 0]
    st['share_shots_with_a_move'] = round(len(nm) / len(shots), 3)
    st['share_shots_net_static_and_no_move'] = round(sum(1 for s in shots if s['n_moves'] == 0 and s['net'] == 'static') / len(shots), 3)
    mv_time = sum(m['length_s'] for s in shots for m in s['moves'])
    st['share_time_in_move'] = round(mv_time / dur, 3)
    moves = [m for s in shots for m in s['moves']]
    st['n_moves'] = len(moves); st['moves_per_10s'] = round(len(moves) / dur * 10, 2)
    kinds = {}
    for m in moves: kinds[m['type']] = kinds.get(m['type'], 0) + 1
    st['move_types'] = kinds
    st['move_types_per_10s'] = {k: round(v / dur * 10, 2) for k, v in kinds.items()}
    if moves:
        ml = np.array([m['length_s'] for m in moves]); mp = np.array([m['peak_speed_px_per_s'] for m in moves])
        me = np.array([m['extent_trans_px'] for m in moves]); mz = np.array([abs(m['extent_logscale']) for m in moves])
        st['move_length_s'] = dict(median=round(float(np.median(ml)), 2), p25=round(pct(ml, 25), 2), p75=round(pct(ml, 75), 2), max=round(float(ml.max()), 2))
        st['move_peak_speed_px_per_s'] = dict(median=round(float(np.median(mp)), 0), p25=round(pct(mp, 25), 0), p75=round(pct(mp, 75), 0), max=round(float(mp.max()), 0))
        st['move_trans_extent_px'] = dict(median=round(float(np.median(me)), 0), p25=round(pct(me, 25), 0), p75=round(pct(me, 75), 0), max=round(float(me.max()), 0))
        st['move_peak_trans_pctW_per_frame'] = dict(median=round(float(np.median([m['peak_trans_pctW_per_frame'] for m in moves])), 2), p25=round(pct([m['peak_trans_pctW_per_frame'] for m in moves], 25), 2), p75=round(pct([m['peak_trans_pctW_per_frame'] for m in moves], 75), 2), max=round(max(m['peak_trans_pctW_per_frame'] for m in moves), 2))
        st['move_peak_zoom_pct_per_frame'] = dict(median=round(float(np.median([m['peak_zoom_pct_per_frame'] for m in moves])), 2), p25=round(pct([m['peak_zoom_pct_per_frame'] for m in moves], 25), 2), p75=round(pct([m['peak_zoom_pct_per_frame'] for m in moves], 75), 2), max=round(max(m['peak_zoom_pct_per_frame'] for m in moves), 2))
        st['move_zoom_extent_logscale'] = dict(median=round(float(np.median(mz)), 3), p75=round(pct(mz, 75), 3), max=round(float(mz.max()), 3))
        cls = {'creep(<400px/s)': 0, 'moderate(400-1500)': 0, 'fast(1500-3000)': 0, 'violent(>3000)': 0}
        for m in moves:
            v = m['peak_speed_px_per_s']
            cls['creep(<400px/s)' if v < 400 else 'moderate(400-1500)' if v < 1500 else 'fast(1500-3000)' if v < 3000 else 'violent(>3000)'] += 1
        st['move_speed_classes'] = cls
        st['move_speed_classes_share'] = {k: round(v / len(moves), 2) for k, v in cls.items()}
        eases = {}
        for m in moves: eases[m['ease']] = eases.get(m['ease'], 0) + 1
        st['move_ease_profiles'] = eases
        st['share_moves_with_parallax_ge_0.25'] = round(float(np.mean([m['parallax_ratio'] >= 0.25 for m in moves])), 2)
    tk = {}
    for e in events: tk[e['kind']] = tk.get(e['kind'], 0) + 1
    st['transitions'] = tk
    st['transitions_per_10s'] = {k: round(v / dur * 10, 2) for k, v in tk.items()}
    dd = [e['dur_frames'] / info['fps'] for e in events if e['kind'] == 'dissolve']
    if dd: st['dissolve_duration_s'] = dict(median=round(float(np.median(dd)), 3), p10=round(pct(dd, 10), 3), p90=round(pct(dd, 90), 3))
    cv = [abs(s['creep_logscale_per_s_on_hold_frames']) for s in shots if s['creep_logscale_per_s_on_hold_frames'] is not None]
    st['creep_logscale_per_s_median_on_hold_frames'] = round(float(np.median(cv)), 4) if cv else None
    jv = [s['jitter_px_rms'] for s in shots if s['jitter_px_rms'] is not None]
    st['jitter_px_rms_median_nonmove_frames'] = round(float(np.median(jv)), 2) if jv else None
    sr = [s['sharp_ratio'] for s in shots if np.isfinite(s['sharp_ratio'])]
    st['sharp_ratio_median'] = round(float(np.median(sr)), 2) if sr else None
    return st

# ----------------------------------------------------------------------------- strips + markdown
def save_strips(path, res, outdir, fps_strip=6):
    from PIL import Image, ImageDraw
    os.makedirs(outdir, exist_ok=True)
    cap = cv2.VideoCapture(path)
    fps = res['info']['fps']; step = max(1, int(round(fps / fps_strip)))
    tw, th = 108, 192; cols = 12
    frames = decode(path, tw, th)
    for s in res['shots']:
        idx = list(range(s['start_frame'], s['end_frame'], step))
        rows = (len(idx) + cols - 1) // cols
        im = Image.new('RGB', (cols * (tw + 1), rows * (th + 13)), 'black'); d = ImageDraw.Draw(im)
        for k, i in enumerate(idx):
            r, c = divmod(k, cols)
            im.paste(Image.fromarray(cv2.cvtColor(frames[i], cv2.COLOR_BGR2RGB)), (c * (tw + 1), r * (th + 13) + 12))
            d.text((c * (tw + 1) + 2, r * (th + 13) + 1), f'{i / fps:.2f}', fill='yellow')
        fn = os.path.join(outdir, f'shot_{s["index"]:03d}.jpg')
        im.save(fn, quality=82); s['strip'] = os.path.basename(fn)

def write_md(res, md_path, strip_rel):
    st = res['stats']; L = []
    L.append(f"# Camera catalogue: {res['name']}\n")
    L.append(f"{st['duration_s']} s, {st['n_shots']} shots ({st['shots_per_10s']} per 10 s). Shot length median {st['shot_len_s']['median']} s (p10 {st['shot_len_s']['p10']}, p90 {st['shot_len_s']['p90']}).\n")
    L.append('Conventions: scale>1 = push-in/zoom-in; dx>0 = content moves right (camera pans/trucks left); dy>0 = content moves down (camera tilts/cranes up). px are 1080-wide pixels.\n')
    L.append('## Statistics\n```json\n' + json.dumps(st, indent=1) + '\n```\n')
    L.append('## Shots\n')
    for s in res['shots']:
        a = s.get('annotation', {})
        L.append(f"### Shot {s['index']}  {s['start_s']:.2f}-{s['end_s']:.2f} s ({s['dur_s']:.2f} s)")
        if a: L.append('**' + ' | '.join(f"{k}: {v}" for k, v in a.items()) + '**\n')
        ti, to = s['transition_in'], s['transition_out']
        L.append(f"- in: {ti['kind'] + ' ' + str(ti['dur_s']) + ' s' if ti else 'start'}; out: {to['kind'] + ' ' + str(to['dur_s']) + ' s' if to else 'end'}")
        L.append(f"- net: {s['net']}; dominant layer zoom x{s['total_zoom_factor']}, trans ({s['total_dx_px']},{s['total_dy_px']}) px; roll {s['total_roll_deg']} deg; hold share {s['hold_frac']}, creep on holds {s['creep_logscale_per_s_on_hold_frames']} ln/s, {s['creep_px_per_s_on_hold_frames']} px/s; jitter rms {s['jitter_px_rms']} px; layers {s['layer_totals']}; centre-lock {s['fg_lock']}")
        for m in s['moves']:
            L.append(f"- MOVE {m['type']} {m['t_start']:.2f}-{m['t_end']:.2f} s ({m['length_s']} s) extent {m['extent_trans_px']} px / logscale {m['extent_logscale']} / roll {m['roll_deg']} deg, peak {m['peak_speed_px_per_s']:.0f} px/s, {m['ease']}, parallax {m['parallax_ratio']}")
        L.append(f"- sharpness centre/ring {s['sharp_ratio']} (first third {s['sharp_ratio_first']}, last third {s['sharp_ratio_last']}) rack-suspect {s['rack_focus_suspect']}")
        if 'strip' in s: L.append(f"\n![shot {s['index']}]({strip_rel}/{s['strip']})\n")
    open(md_path, 'w').write('\n'.join(L))


# ----------------------------------------------------------------------------- rule check against reference bands
def rule_metrics(res):
    """The scalar rules used for PASS/FAIL (see docs/motion/CAMERA_CATALOGUE.md section 5)."""
    st = res['stats']; dur = st['duration_s']; shots = res['shots']
    mv = [m for s in shots for m in s['moves']]
    ev = res['events']
    hard = sum(1 for e in ev if e['kind'] in ('cut', 'whip-cut') or e['kind'].startswith('hard'))
    dis = [e['dur_frames'] / 30.0 for e in ev if 'dissolve' in e['kind'] or e['kind'].startswith('fade')]
    out = {}
    out['shots_per_10s'] = st['shots_per_10s']
    out['shot_len_median_s'] = st['shot_len_s']['median']
    out['hard_cuts_per_10s'] = round(hard / dur * 10, 2)
    out['dissolve_len_median_s'] = round(float(np.median(dis)), 3) if dis else 0.0
    out['transitions_per_10s'] = round(len(ev) / dur * 10, 2)
    out['dissolve_share_of_transitions'] = round(sum(1 for e in ev if 'dissolve' in e['kind']) / max(len(ev), 1), 2)
    out['moves_per_10s'] = st['moves_per_10s']
    out['share_time_in_move'] = st['share_time_in_move']
    out['move_len_median_s'] = st.get('move_length_s', {}).get('median')
    out['move_trans_extent_median_px'] = st.get('move_trans_extent_px', {}).get('median')
    out['move_zoom_extent_median_ln'] = st.get('move_zoom_extent_logscale', {}).get('median')
    out['peak_trans_median_pctW_per_frame'] = st.get('move_peak_trans_pctW_per_frame', {}).get('median')
    out['peak_zoom_median_pct_per_frame'] = st.get('move_peak_zoom_pct_per_frame', {}).get('median')
    out['share_moves_parallax'] = st.get('share_moves_with_parallax_ge_0.25')
    n = max(len(mv), 1)
    out['share_push_in'] = round(sum(m['type'].startswith('push-in') for m in mv) / n, 2)
    out['share_non_zoom_moves'] = round(sum(not (m['type'].startswith('push-in') or m['type'].startswith('pull-out')) for m in mv) / n, 2)
    out['whip_moves_per_min'] = round(sum(m['type'] == 'whip' for m in mv) / dur * 60, 1)
    out['orbit_moves_per_min'] = round(sum(m['type'].startswith('orbit') for m in mv) / dur * 60, 1)
    out['n_move_types'] = len({m['type'].replace('+roll', '') for m in mv})
    out['share_shots_first_move_within_0.6s'] = round(float(np.mean([(s['moves'][0]['t_start'] - s['start_s']) < 0.6 for s in shots if s['moves']] or [0])), 2)
    out['share_shots_with_move'] = st['share_shots_with_a_move']
    out['longest_blank_frame_run_s'] = res.get('longest_blank_run_s')
    return out

def make_bands(paths):
    """reference bands = [min, max] over the reference videos, widened by 15 % (>= 0.05 absolute)."""
    ms = [rule_metrics(json.load(open(p))) for p in paths]
    bands = {}
    for k in ms[0]:
        v = [m[k] for m in ms if m.get(k) is not None]
        if not v: continue
        lo, hi = min(v), max(v); w = max(0.15 * (abs(lo) + abs(hi)) / 2, 0.05)
        bands[k] = [round(max(0.0, lo - w), 3), round(min(1.0, hi + w) if hi <= 1.0 else hi + w, 3)]
    bands['longest_blank_frame_run_s'] = [0.0, 0.4]      # a solid white/black hold longer than a 0.3 s fade is a defect (refs: none)
    return bands

def check(res, bands):
    m = rule_metrics(res); rows = []
    for k, (lo, hi) in bands.items():
        v = m.get(k)
        ok = v is not None and lo <= v <= hi
        rows.append((k, v, lo, hi, 'PASS' if ok else 'FAIL'))
    return rows

def blank_run(path, thr=6):
    """longest run (s) of frames that are almost uniform (std < thr) - e.g. a white/black hold"""
    fr = decode(path, 54, 96); g = fr.reshape(len(fr), -1, 3).mean(2)
    flat = g.std(1) < thr; best = cur = 0
    for f in flat:
        cur = cur + 1 if f else 0; best = max(best, cur)
    return round(best / 30.0, 2)

def compare(results):
    """Print a numeric side-by-side of key statistics."""
    keys = [('n_shots', lambda s: s['n_shots']), ('shots_per_10s', lambda s: s['shots_per_10s']),
            ('shot_len median s', lambda s: s['shot_len_s']['median']), ('shot_len p90 s', lambda s: s['shot_len_s']['p90']),
            ('share shots with a move', lambda s: s['share_shots_with_a_move']),
            ('share time in move', lambda s: s['share_time_in_move']), ('moves per 10 s', lambda s: s['moves_per_10s']),
            ('move length median s', lambda s: s.get('move_length_s', {}).get('median')),
            ('move peak speed median px/s', lambda s: s.get('move_peak_speed_px_per_s', {}).get('median')),
            ('move trans extent median px', lambda s: s.get('move_trans_extent_px', {}).get('median')),
            ('move zoom extent median |ln s|', lambda s: s.get('move_zoom_extent_logscale', {}).get('median')),
            ('share moves with parallax', lambda s: s.get('share_moves_with_parallax_ge_0.25')),
            ('dissolves per 10 s', lambda s: s['transitions_per_10s'].get('dissolve', 0)),
            ('hard cuts per 10 s', lambda s: round(sum(v for k, v in s['transitions_per_10s'].items() if k in ('cut', 'whip-cut') or k.startswith('hard')), 2)),
            ('whips per 10 s', lambda s: s['transitions_per_10s'].get('whip', 0)),
            ('hold-frame creep |ln s|/s', lambda s: s.get('creep_logscale_per_s_median_on_hold_frames')),
            ('hold-frame jitter rms px', lambda s: s.get('jitter_px_rms_median_nonmove_frames')),
            ('sharp centre/ring median', lambda s: s['sharp_ratio_median'])]
    names = [r['name'] for r in results]
    w = max(len(k) for k, _ in keys) + 2
    print(' ' * w + ''.join(f'{n[:16]:>18}' for n in names))
    for k, f in keys:
        print(k.ljust(w) + ''.join(f'{str(f(r["stats"])):>18}' for r in results))

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('video', nargs='?')
    ap.add_argument('--out'); ap.add_argument('--strips'); ap.add_argument('--md'); ap.add_argument('--name')
    ap.add_argument('--overrides'); ap.add_argument('--compare', nargs='*')
    ap.add_argument('--make-bands', nargs='*', help='shots json files of the references -> writes --bands'); ap.add_argument('--bands'); ap.add_argument('--check', action='store_true', help='PASS/FAIL the analysed video against --bands')
    a = ap.parse_args()
    results = []
    if a.make_bands:
        b = make_bands(a.make_bands); json.dump(b, open(a.bands, 'w'), indent=1); print(json.dumps(b, indent=1)); return
    if a.video:
        ov = json.load(open(a.overrides)) if a.overrides else None
        res = build(a.video, a.name, ov)
        res['longest_blank_run_s'] = blank_run(a.video)
        if a.strips: save_strips(a.video, res, a.strips)
        if a.out:
            json.dump(res, open(a.out, 'w'), indent=1)
            np.savez_compressed(os.path.splitext(a.out)[0] + '_series.npz', **{k + '_' + n_: v[i_] for k, v in build.series.items() for i_, n_ in enumerate(('ls', 'th', 'tx', 'ty', 'q'))})
        if a.md: write_md(res, a.md, os.path.relpath(a.strips, os.path.dirname(os.path.abspath(a.md))) if a.strips else '')
        results.append(res)
        print(json.dumps(res['stats'], indent=1))
        if a.check and a.bands:
            rows = check(res, json.load(open(a.bands)))
            print('\nRULE CHECK vs reference bands')
            for k, v, lo, hi, r in rows: print(f'  {r}  {k}: {v}   band [{lo}, {hi}]')
            print('  PASS %d / %d' % (sum(r[4] == 'PASS' for r in rows), len(rows)))
    for c in (a.compare or []):
        results.append(json.load(open(c)))
    if len(results) > 1: compare(results)

if __name__ == '__main__':
    main()
