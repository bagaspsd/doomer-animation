"""Video measurements shared by build_reference.py and score.py.  Needs numpy + opencv (reverse-video venv).

analyse(path) -> dict with
  meta        duration, fps, size
  cuts        list of cut times (s)            (own detector, 15 fps, see detect_cuts)
  shots       [{t0,t1,dur,...per-shot motion/zoom...}]
  frame       {metric: [per sampled frame values]}  (sampled at SAMPLE_FPS)
  t_frame     times of those samples
Everything is deterministic.
"""
import subprocess, json, sys
import numpy as np, cv2

W, H = 360, 640            # analysis resolution (9:16)
AFPS = 15                  # analysis fps (cuts, motion)
SAMPLE_EVERY = 3           # still metrics every 3rd analysis frame = 5 fps


def probe(path):
    r = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries',
                        'stream=width,height,r_frame_rate,duration:format=duration', '-of', 'json', path],
                       capture_output=True, text=True).stdout
    j = json.loads(r)
    s = j['streams'][0]
    n, d = s['r_frame_rate'].split('/')
    dur = float(j['format']['duration'])
    return dict(width=s['width'], height=s['height'], fps=float(n) / float(d), duration=dur)


def frames(path, fps=AFPS, w=W, h=H):
    """Yield BGR uint8 frames at fps, letterboxed-free scale to w x h."""
    cmd = ['ffmpeg', '-v', 'error', '-i', path, '-vf', f'fps={fps},scale={w}:{h}:flags=area', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-']
    p = subprocess.Popen(cmd, stdout=subprocess.PIPE)
    n = w * h * 3
    while True:
        b = p.stdout.read(n)
        if len(b) < n:
            break
        yield np.frombuffer(b, np.uint8).reshape(h, w, 3)
    p.wait()


# ---------------------------------------------------------------- per-frame still metrics
_ring = None
def _masks():
    global _ring
    if _ring is None:
        yy, xx = np.mgrid[0:H, 0:W]
        nx, ny = (xx - W / 2) / (W / 2), (yy - H / 2) / (H / 2)
        r = np.sqrt(nx ** 2 + ny ** 2)
        _ring = (r > 1.0, r < 0.45)       # corners/edges vs centre
    return _ring


def still_metrics(bgr):
    g = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY).astype(np.float32) / 255
    hsv = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV).astype(np.float32)
    S, V = hsv[..., 1] / 255, hsv[..., 2] / 255
    b, gg, r = [bgr[..., i].astype(np.float32) for i in range(3)]
    luma = 0.2126 * r / 255 + 0.7152 * gg / 255 + 0.0722 * b / 255
    p = np.percentile(luma, [2, 5, 50, 95, 98])
    m = {}
    m['luma_mean'] = float(luma.mean())
    m['luma_p5'] = float(p[1]); m['luma_p95'] = float(p[3])
    m['contrast_p95_p5'] = float(p[3] - p[1])
    m['luma_std'] = float(luma.std())
    m['sat_mean'] = float(S.mean())
    m['sat_p90'] = float(np.percentile(S, 90))
    rg, yb = r - gg, 0.5 * (r + gg) - b
    m['colourfulness'] = float((np.hypot(rg.std(), yb.std()) + 0.3 * np.hypot(rg.mean(), yb.mean())) / 255)
    # colour richness: entropy of 6-bit (4/4/4 per channel) colour histogram, bits
    q = (bgr >> 6).astype(np.int32)
    idx = q[..., 0] * 16 + q[..., 1] * 4 + q[..., 2]
    hist = np.bincount(idx.ravel(), minlength=64).astype(np.float64); hist /= hist.sum()
    nz = hist[hist > 0]
    m['colour_entropy'] = float(-(nz * np.log2(nz)).sum())
    # finer: 12-bit (16 levels/channel) number of colours holding >0.1% of pixels
    q4 = (bgr >> 4).astype(np.int32)
    idx4 = q4[..., 0] * 256 + q4[..., 1] * 16 + q4[..., 2]
    h4 = np.bincount(idx4.ravel(), minlength=4096).astype(np.float64); h4 /= h4.sum()
    m['n_colours_01pct'] = float((h4 > 0.001).sum())
    # edges / ink
    gx = cv2.Sobel(g, cv2.CV_32F, 1, 0, ksize=3); gy = cv2.Sobel(g, cv2.CV_32F, 0, 1, ksize=3)
    mag = np.hypot(gx, gy)
    m['edge_density'] = float((mag > 0.25).mean())          # strong edges
    m['edge_density_soft'] = float((mag > 0.08).mean())
    # ink lines = thin very dark structures: dark pixels that are not part of a big dark region
    dark = (luma < 0.12).astype(np.uint8)
    big = cv2.morphologyEx(dark, cv2.MORPH_OPEN, np.ones((9, 9), np.uint8))
    thin = dark & (1 - big)
    m['dark_frac'] = float(dark.mean())
    m['ink_thin_frac'] = float(thin.mean())
    # local contrast: mean local std in 8x8 tiles (of luma)
    mu = cv2.blur(g, (9, 9)); mu2 = cv2.blur(g * g, (9, 9))
    ls = np.sqrt(np.maximum(mu2 - mu * mu, 0))
    m['local_contrast'] = float(ls.mean())
    # texture / flatness / blur on 18x32 grid of 20px tiles
    lap = np.abs(cv2.Laplacian(g, cv2.CV_32F, ksize=3))
    T = 20
    gh, gw = H // T, W // T
    sd = ls[:gh * T, :gw * T].reshape(gh, T, gw, T)  # local std already; tile std of luma instead:
    tile = g[:gh * T, :gw * T].reshape(gh, T, gw, T)
    tstd = tile.std(axis=(1, 3))
    tlap = lap[:gh * T, :gw * T].reshape(gh, T, gw, T).mean(axis=(1, 3))
    tgrad = mag[:gh * T, :gw * T].reshape(gh, T, gw, T).max(axis=(1, 3))
    m['flat_frac'] = float((tstd < 0.012).mean())              # flat-shaded / empty tiles
    textured = tstd >= 0.02
    sharp = tgrad[textured]                                     # peak edge strength in textured tiles
    # blurry = tile has real luminance structure but no sharp edge anywhere in it
    blur = textured & (tgrad < 0.30)
    m['blur_frac'] = float(blur.mean())
    m['sharp_frac'] = float((tgrad >= 0.30).mean())
    # ratio between sharpest region and the typical one: DoF => strong spread
    tg = tgrad.ravel()
    m['sharp_spread'] = float(np.percentile(tg, 90) - np.percentile(tg, 30))
    # painterly-richness proxies
    m['untextured_frac'] = float((ls < 0.008).mean())            # 9x9 neighbourhoods with essentially no luminance variation
    em = cv2.dilate((mag > 0.12).astype(np.uint8), np.ones((5, 5), np.uint8))
    m['interior_texture'] = float(lap[em == 0].mean()) if (em == 0).any() else 0.0   # fine detail away from edges
    lab = cv2.cvtColor(bgr, cv2.COLOR_BGR2LAB).astype(np.float32)
    ab = lab[..., 1:3][:gh * T, :gw * T].reshape(gh, T, gw, T, 2)
    m['chroma_tile_var'] = float(ab.std(axis=(1, 3)).mean() / 255)   # colour variation inside 20 px tiles
    # vignette
    edge, centre = _masks()
    m['vignette'] = float(1 - luma[edge].mean() / max(luma[centre].mean(), 1e-3))
    # warmth: (R-B) mean
    m['warmth'] = float((r - b).mean() / 255)
    return m, hsv


# ---------------------------------------------------------------- captions
def caption_metrics(bgr, hsv):
    """Locate burned-in caption: near-white fill with a black outline.  Returns (mask_area_frac, cy, x0, x1, y0, y1, cx)
    The mask = white pixels (V>.88,S<.15) that have black (V<.18) within 3 px, restricted to connected blobs of word size."""
    V = hsv[..., 2] / 255; S = hsv[..., 1] / 255
    white = ((V > 0.88) & (S < 0.18)).astype(np.uint8)
    dark = (V < 0.18).astype(np.uint8)
    nearblack = cv2.dilate(dark, np.ones((5, 5), np.uint8))
    m = white & nearblack
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((5, 9), np.uint8))
    m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    n, lab, st, cen = cv2.connectedComponentsWithStats(m, connectivity=8)
    best = None
    # merge into text-line bands: take component boxes with letter-like size
    boxes = []
    for i in range(1, n):
        x, y, w, h, a = st[i]
        if a < 60 or h < 8 or h > 0.12 * H or w > 0.95 * W:
            continue
        boxes.append((x, y, w, h, a))
    if not boxes:
        return None
    # largest horizontal band: cluster by y centre
    ys = np.array([b[1] + b[3] / 2 for b in boxes]); wts = np.array([b[4] for b in boxes], float)
    cy0 = ys[np.argmax(wts)]
    sel = [b for b in boxes if abs(b[1] + b[3] / 2 - cy0) < 0.04 * H]
    x0 = min(b[0] for b in sel); x1 = max(b[0] + b[2] for b in sel)
    y0 = min(b[1] for b in sel); y1 = max(b[1] + b[3] for b in sel)
    area = sum(b[4] for b in sel)
    if area < 150 or (x1 - x0) < 0.06 * W:
        return None
    return dict(area=area / (W * H), cy=(y0 + y1) / 2 / H, cx=(x0 + x1) / 2 / W, wfrac=(x1 - x0) / W, hfrac=(y1 - y0) / H,
                box=(x0 / W, y0 / H, x1 / W, y1 / H))


# ---------------------------------------------------------------- characters (heads)
def head_metrics(bgr, hsv):
    """Detect cartoon heads: roundish, light, low-ish saturation blob ringed by dark outline.
    returns list of (diameter/width, cx, cy) normalised."""
    V = hsv[..., 2] / 255; S = hsv[..., 1] / 255
    light = ((V > 0.62) & (S < 0.42)).astype(np.uint8)
    light = cv2.morphologyEx(light, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    dark = (V < 0.22).astype(np.uint8)
    n, lab, st, cen = cv2.connectedComponentsWithStats(light, connectivity=4)
    out = []
    for i in range(1, n):
        x, y, w, h, a = st[i]
        if a < 0.0030 * W * H or a > 0.45 * W * H:
            continue
        if w > 0.95 * W or h > 0.95 * H:
            continue
        ar = w / h
        if not (0.55 < ar < 1.8):
            continue
        fill = a / (w * h)
        if fill < 0.60:           # circle fills pi/4 = .785 of box; allow eyes/mouth holes
            continue
        # dark ring around component
        comp = (lab[y:y + h, x:x + w] == i).astype(np.uint8)
        pad = 6
        y0, y1, x0, x1 = max(0, y - pad), min(H, y + h + pad), max(0, x - pad), min(W, x + w + pad)
        cm = np.zeros((y1 - y0, x1 - x0), np.uint8)
        cm[y - y0:y - y0 + h, x - x0:x - x0 + w] = comp
        ring = cv2.dilate(cm, np.ones((7, 7), np.uint8)) & (1 - cm)
        rs = ring.sum()
        if rs < 20:
            continue
        dk = (dark[y0:y1, x0:x1] & ring).sum() / rs
        # inside also has dark features (eyes)
        ell = np.zeros((h, w), np.uint8); cv2.ellipse(ell, (w // 2, h // 2), (max(1, w // 2 - 2), max(1, h // 2 - 2)), 0, 0, 360, 1, -1)
        inside_dark = (dark[y:y + h, x:x + w] & ell).sum() / max(1, ell.sum())
        if dk > 0.40 and inside_dark > 0.004:
            out.append(((w + h) / 2 / W, (x + w / 2) / W, (y + h / 2) / H))
    return out


# ---------------------------------------------------------------- cuts
def _hist(x):
    q = (x >> 6).astype(np.int32)
    h = np.bincount((q[..., 0] * 16 + q[..., 1] * 4 + q[..., 2]).ravel(), minlength=64).astype(np.float64)
    return h / h.sum()


def cut_features(small_bgr):
    """small_bgr: (N,160,90,3) uint8 @ AFPS.  Returns dict of per-frame series."""
    N = len(small_bgr)
    g = np.array([cv2.cvtColor(x, cv2.COLOR_BGR2GRAY) for x in small_bgr]).astype(np.float32) / 255
    lo = np.array([cv2.resize(x, (22, 40), interpolation=cv2.INTER_AREA) for x in small_bgr]).astype(np.float32) / 255
    Hs = np.array([_hist(x) for x in small_bgr])
    d1 = np.zeros(N); h1 = np.zeros(N); h3 = np.zeros(N); d3 = np.zeros(N)
    for i in range(1, N):
        d1[i] = np.abs(g[i] - g[i - 1]).mean()
        h1[i] = 0.5 * np.abs(Hs[i] - Hs[i - 1]).sum()
    for i in range(3, N):
        h3[i] = 0.5 * np.abs(Hs[i] - Hs[i - 3]).sum()
        d3[i] = np.abs(lo[i] - lo[i - 3]).mean()
    return dict(d1=d1, h1=h1, h3=h3, d3=d3)


def detect_cuts(f, fps=AFPS):
    """Shot boundaries = spikes of a 3-frame (0.2 s) span change, which catches hard cuts, whips, zoom-blur and
    cross-dissolves alike (the reference channel hides most cuts inside 0.2-0.5 s whips).  Camera moves inside a shot
    do not spike because their colour distribution barely changes.  Union with a hard-cut detector on frame-to-frame
    pixel change for cuts between two shots of the same palette.
    returns (cut times seconds, score series)"""
    from scipy.signal import find_peaks
    d1, h1, h3, d3 = f['d1'], f['h1'], f['h3'], f['d3']
    N = len(d1)
    s = h3 + d3
    pk, _ = find_peaks(s, height=0.22, distance=4, prominence=0.10)
    cuts = [p - 1.0 for p in pk]                    # centre of the 3-frame span ends at p; boundary ~ p-1
    # hard cuts: single-step spike vs neighbours
    sh = 2.0 * d1 + h1
    for i in range(1, N):
        lo, hi = max(1, i - 5), min(N, i + 6)
        nb = np.concatenate([sh[lo:i], sh[i + 1:hi]])
        base = np.median(nb) if len(nb) else 0
        if sh[i] >= max(0.16, 3.5 * base + 0.08) and sh[i] >= sh[max(1, i - 1):min(N, i + 2)].max():
            if all(abs(i - c) > 3 for c in cuts):
                cuts.append(float(i) - 0.5)
    cuts = sorted(cuts)
    return [c / fps for c in cuts if c / fps > 0.25], s


# ---------------------------------------------------------------- motion
def flow_stats(g0, g1, fps=AFPS):
    """Farneback on small gray frames (uint8). returns dict pan x/y (frac of width per s), zoom (1/s), energy (frac width/s), resid"""
    f = cv2.calcOpticalFlowFarneback(g0, g1, None, 0.5, 3, 15, 3, 5, 1.2, 0)
    h, w = g0.shape
    u, v = f[..., 0] / w * fps, f[..., 1] / w * fps          # frac of width per second
    yy, xx = np.mgrid[0:h, 0:w]
    nx, ny = (xx - w / 2) / w, (yy - h / 2) / w
    st = 4
    A = np.stack([np.ones(u[::st, ::st].size), nx[::st, ::st].ravel()], 1)
    sol_u = np.linalg.lstsq(A, u[::st, ::st].ravel(), rcond=None)[0]
    A2 = np.stack([np.ones(u[::st, ::st].size), ny[::st, ::st].ravel()], 1)
    sol_v = np.linalg.lstsq(A2, v[::st, ::st].ravel(), rcond=None)[0]
    zoom = 0.5 * (sol_u[1] + sol_v[1])
    # fit full model tx,ty,zoom
    A3 = np.zeros((2 * u[::st, ::st].size, 3))
    n = u[::st, ::st].size
    A3[:n, 0] = 1; A3[:n, 2] = nx[::st, ::st].ravel()
    A3[n:, 1] = 1; A3[n:, 2] = ny[::st, ::st].ravel()
    b3 = np.concatenate([u[::st, ::st].ravel(), v[::st, ::st].ravel()])
    sol = np.linalg.lstsq(A3, b3, rcond=None)[0]
    res = b3 - A3 @ sol
    mag = np.hypot(u, v)
    return dict(tx=float(sol[0]), ty=float(sol[1]), zoom=float(sol[2]),
                energy=float(mag.mean()), resid=float(np.abs(res).mean()), p90=float(np.percentile(mag, 90)))


def analyse(path, progress=False):
    meta = probe(path)
    smalls, flows, times = [], [], []
    still = {}
    caps, heads = [], []
    prev_g8 = None
    keep_fr = []
    for i, bgr in enumerate(frames(path)):
        t = i / AFPS
        smalls.append(cv2.resize(bgr, (90, 160), interpolation=cv2.INTER_AREA))
        g_flow = cv2.resize(bgr, (144, 256), interpolation=cv2.INTER_AREA)
        g_flow = cv2.cvtColor(g_flow, cv2.COLOR_BGR2GRAY)
        if prev_g8 is not None:
            flows.append(flow_stats(prev_g8, g_flow))
        else:
            flows.append(None)
        prev_g8 = g_flow
        times.append(t)
        if i % SAMPLE_EVERY == 0:
            m, hsv = still_metrics(bgr)
            for k, v in m.items():
                still.setdefault(k, []).append(v)
            caps.append(caption_metrics(bgr, hsv))
            heads.append(head_metrics(bgr, hsv))
            keep_fr.append(t)
        if progress and i % 150 == 0:
            print(f'  {path}: {t:.0f}s', file=sys.stderr)
    cuts, s = detect_cuts(cut_features(np.array(smalls)))
    return dict(meta=meta, cuts=cuts, flows=flows, still=still, t_still=keep_fr, caps=caps, heads=heads,
                cutscore=s.tolist())
