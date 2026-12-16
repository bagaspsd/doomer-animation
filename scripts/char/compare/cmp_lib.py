"""Measurement library for the character compare tool (numpy/cv2/scipy). Works on 1344x756 sheet images, per panel window from layout.json.
Everything is measured identically on the reference sheet and on a rendered sheet, then compared (ratios, not absolute pixels, wherever scale could differ)."""
import cv2, json, os, numpy as np
from scipy import ndimage as ndi

HERE = os.path.dirname(os.path.abspath(__file__))
LAYOUT = json.load(open(os.path.join(HERE, 'layout.json')))
INK_THR = {'wojak': 120, 'npc': 75}  # gray level below which a pixel is line-work (npc skin is 168, so lower)

def load_gray(path):
    im = cv2.imread(path, cv2.IMREAD_COLOR)
    if im is None: raise SystemExit('cannot read ' + path)
    if im.shape[:2] != (756, 1344): im = cv2.resize(im, (1344, 756), interpolation=cv2.INTER_AREA)
    g = cv2.cvtColor(im, cv2.COLOR_BGR2GRAY)
    # saturated colour (costume, blood, tongue, sweat) is never line-work: lift it above the ink threshold, keep it non-white for silhouettes
    sat = cv2.cvtColor(im, cv2.COLOR_BGR2HSV)[:, :, 1]
    g = np.where((sat > 70) & (g < 200), 200, g).astype(np.uint8)
    return im, g

def largest(m):
    lab, n = ndi.label(m)
    if n <= 1: return m
    sizes = ndi.sum(m, lab, range(1, n + 1)); return lab == (1 + int(np.argmax(sizes)))

def silhouette(g, win, seal=False):
    """filled silhouette (line-work included) of the main object in the window: flood the white background from the window border.
    seal=True first closes the object's open bottom edge (head panels are cut off at the shoulders) with a straight line"""
    x0, y0, x1, y1 = win
    c = g[y0:y1, x0:x1]
    ink = cv2.dilate((c < 240).astype(np.uint8), np.ones((3, 3), np.uint8))
    if seal:
        ys, xs = np.where(c < 200)
        if len(ys):
            yb = ys.max(); xb = xs[ys >= yb - 3]
            ink[max(0, yb - 1):yb + 2, xb.min():xb.max() + 1] = 1
        pad = 40
        big = cv2.copyMakeBorder(ink, pad, pad, pad, pad, cv2.BORDER_CONSTANT, value=0)
        big = cv2.morphologyEx(big, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (41, 41)))
        s = ndi.binary_fill_holes(big > 0)[pad:-pad, pad:-pad]
        # the closing fattens the outline a little: shave it back
        s = cv2.erode(s.astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))).astype(bool)
        s = largest(s)
    else:
        ink = cv2.dilate(ink, np.ones((3, 3), np.uint8))  # 5x5 total: hairline seams between rigid pieces must not leak the background
        lab, n = ndi.label(ink == 0)
        border = {b for b in np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]])) if b}
        s = largest(~np.isin(lab, list(border)))
    out = np.zeros(g.shape, bool); out[y0:y1, x0:x1] = s
    return out

def bbox(m):
    ys, xs = np.where(m)
    if len(ys) == 0: return None
    return [int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())]

def thin(b):
    """Zhang-Suen thinning (numpy, vectorised) of a boolean image"""
    im = np.pad(b.astype(np.uint8), 1)
    for _ in range(12):
        changed = False
        for step in (0, 1):
            P = [im[:-2, 1:-1], im[:-2, 2:], im[1:-1, 2:], im[2:, 2:], im[2:, 1:-1], im[2:, :-2], im[1:-1, :-2], im[:-2, :-2]]  # P2..P9
            C = im[1:-1, 1:-1]
            B = sum(p.astype(np.int16) for p in P)
            A = sum(((P[i] == 0) & (P[(i + 1) % 8] == 1)).astype(np.int16) for i in range(8))
            if step == 0: c3 = (P[0] * P[2] * P[4] == 0) & (P[2] * P[4] * P[6] == 0)
            else: c3 = (P[0] * P[2] * P[6] == 0) & (P[0] * P[4] * P[6] == 0)
            rm = (C == 1) & (B >= 2) & (B <= 6) & (A == 1) & c3
            if rm.any(): changed = True; im[1:-1, 1:-1][rm] = 0
        if not changed: break
    return im[1:-1, 1:-1].astype(bool)

def line_weight(g, m, thr, region=None):
    """mean stroke width (px, sheet scale) of the thin line-work inside mask m = (summed ink coverage) / (skeleton length), counting only strokes
    thinner than ~5 px (filled pupils, black trousers, stubble clumps are excluded)"""
    ink = (g < 128) & m
    if region is not None: ink &= region
    if ink.sum() < 30: return None
    dt = cv2.distanceTransform(ink.astype(np.uint8), cv2.DIST_L2, 5)
    thick = cv2.dilate((dt >= 2.6).astype(np.uint8), np.ones((9, 9), np.uint8)).astype(bool)
    t = ink & ~thick
    if t.sum() < 30: return None
    sk = thin(t)
    L = sk.sum() * 1.12  # diagonal steps of an 8-connected skeleton are 1.41 long: average correction
    near = cv2.dilate(t.astype(np.uint8), np.ones((5, 5), np.uint8)).astype(bool)
    cov = ((255.0 - g[near]) / 255.0).sum()
    return float(cov / L) if L > 20 else None

def width_profile(m, y0, y1):
    return np.array([m[y].sum() for y in range(y0, y1 + 1)], float)

def head_split(m, bb, head=True, is_fig=True):
    """row where the head+neck ends and the shoulders begin: the head's widest row, then the narrowest (jaw / neck) row, then the first
    row where the silhouette widens again to 1.3x that minimum. Same rule on reference and render."""
    x0, y0, x1, y1 = bb; H = y1 - y0 + 1
    w = ndi.uniform_filter1d(width_profile(m, y0, y1), 5)
    top = w[:max(int(H * (0.25 if is_fig else 0.6)), 3)]
    wide = int(np.argmax(top))
    hi = int(H * (0.5 if is_fig else 0.97))
    lo = wide + max(3, int(H * 0.03))
    seg = w[lo:hi + 1]
    if len(seg) < 3: return y0 + int(H * 0.3)
    k = lo + int(np.argmin(seg)); mn = w[k]
    r = k
    while r < min(hi + 1, len(w) - 1) and w[r] < mn * (1.3 if is_fig else 1.08): r += 1
    return y0 + r

def arm_thickness(g, m, bb, thr):
    """median distance between the outer outline stroke and the next stroke / gap towards the body (= arm thickness, outline-centre to
    outline-centre), both arms, rows 40..58% of the figure height"""
    x0, y0, x1, y1 = bb; H = y1 - y0 + 1; vals = []
    ink = g < thr
    for fy in np.linspace(0.40, 0.58, 10):
        y = int(y0 + fy * H)
        xs = np.where(m[y])[0]
        if len(xs) == 0: continue
        for side in (0, 1):
            seq = list(range(xs.min(), xs.max() + 1)) if side == 0 else list(range(xs.max(), xs.min() - 1, -1))
            i = 0
            while i < len(seq) and not ink[y, seq[i]]: i += 1
            s1 = i
            while i < len(seq) and ink[y, seq[i]]: i += 1
            e1 = i
            if e1 >= len(seq): continue
            j = e1
            while j < len(seq) and m[y, seq[j]] and not ink[y, seq[j]]: j += 1
            if j < len(seq) and j - e1 >= 4:
                s2 = j
                while j < len(seq) and ink[y, seq[j]]: j += 1
                vals.append(((s2 + j) / 2.0) - ((s1 + e1) / 2.0))
    return float(np.median(vals)) if vals else None

def hand_bottom(m, bb):
    """lowest row where the outer left silhouette edge is still the arm (x_min near its value at 55% height)"""
    x0, y0, x1, y1 = bb; H = y1 - y0 + 1
    xmin = np.full(H, 1e9)
    for k in range(H):
        xs = np.where(m[y0 + k])[0]
        if len(xs): xmin[k] = xs.min()
    ref = xmin[int(H * 0.52)]
    last = int(H * 0.52)
    for k in range(int(H * 0.52), H):
        if xmin[k] <= ref + 12: last = k
    return last / (H - 1)

def chamfer(a, b):
    """symmetric mean nearest distance (px) between two boolean ink maps"""
    if a.sum() == 0 or b.sum() == 0: return 1e3
    da = cv2.distanceTransform((~a).astype(np.uint8), cv2.DIST_L2, 3)
    db = cv2.distanceTransform((~b).astype(np.uint8), cv2.DIST_L2, 3)
    return float((da[b].mean() + db[a].mean()) / 2)

def face_features(g, m, head_bb, thr):
    """eye line + mouth line relative to the head box (fractions of its height), from interior ink inside the face (outline band eroded away).
    eyes = the pair of thick dark blobs (pupils / dot eyes / eye shapes) at similar height, mouth = ink-mass centroid of the lower band"""
    x0, y0, x1, y1 = head_bb; W = x1 - x0 + 1; H = y1 - y0 + 1
    k = max(9, int(0.11 * W)) | 1
    inner = cv2.erode(m.astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k))).astype(bool)
    inner[:, :x0] = False; inner[:, x1 + 1:] = False; inner[:y0] = False; inner[y1 + 1:] = False
    ink = (g < 128) & inner
    dark = (g < 70) & inner
    out = {'ink_frac': float(ink.sum() / max(1, inner.sum()))}
    dt = cv2.distanceTransform(dark.astype(np.uint8), cv2.DIST_L2, 5)
    thick = dt >= 1.5
    lab, n = ndi.label(cv2.dilate(thick.astype(np.uint8), np.ones((3, 3), np.uint8)))
    blobs = []
    for i in range(1, n + 1):
        ys, xs = np.where((lab == i) & thick)
        if len(ys) < 5: continue
        blobs.append({'a': len(ys), 'cx': (xs.mean() - x0) / W, 'cy': (ys.mean() - y0) / H, 'w': (xs.max() - xs.min() + 1) / W, 'h': (ys.max() - ys.min() + 1) / W})
    out['n_blobs'] = len(blobs)
    best = None
    cand = [c for c in blobs if 0.15 < c['cy'] < 0.7 and c['w'] < 0.16 and c['a'] >= 10 and c['w'] / max(c['h'], 1e-3) > 0.5]
    for i in range(len(cand)):
        for j in range(i + 1, len(cand)):
            p, q = cand[i], cand[j]
            if abs(p['cy'] - q['cy']) > 0.07 or abs(p['cx'] - q['cx']) < 0.2: continue
            sc = min(p['a'], q['a'])
            if best is None or sc > best[0]: best = (sc, p, q)
    if best:
        p, q = sorted([best[1], best[2]], key=lambda c: c['cx'])
        out['eye_y'] = (p['cy'] + q['cy']) / 2; out['eye_xl'] = p['cx']; out['eye_xr'] = q['cx']
    ys, xs = np.where(ink)
    sel = ys > y0 + 0.62 * H
    if sel.sum() >= 12:
        out['mouth_y'] = float((ys[sel].mean() - y0) / H); out['mouth_x'] = float((xs[sel].mean() - x0) / W)
    return out

def ink_heat(g, m, bb, thr, n=12):
    x0, y0, x1, y1 = bb
    inner = cv2.erode(m.astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (21, 21))).astype(bool)
    ink = ((g < thr) & inner)[y0:y1 + 1, x0:x1 + 1].astype(np.float32)
    h = cv2.resize(ink, (n, n), interpolation=cv2.INTER_AREA)
    h = cv2.GaussianBlur(h, (0, 0), 0.8)
    return h

def corr(a, b):
    a = a.ravel() - a.mean(); b = b.ravel() - b.mean()
    d = np.linalg.norm(a) * np.linalg.norm(b)
    return float(a @ b / d) if d > 1e-9 else 0.0

def fit_masks(mr, mt, how):
    """warp the test mask onto the reference frame. how='feet': scale by height, align feet-bottom + centre; 'top': scale by height, align top + centre"""
    br, bt = bbox(mr), bbox(mt)
    if bt is None: return np.zeros_like(mt), 1.0, (0, 0)
    s = (br[3] - br[1] + 1) / (bt[3] - bt[1] + 1)
    cxr, cxt = (br[0] + br[2]) / 2, (bt[0] + bt[2]) / 2
    ty = (br[3] - bt[3] * s) if how == 'feet' else (br[1] - bt[1] * s)
    M = np.array([[s, 0, cxr - cxt * s], [0, s, ty]], np.float32)
    w = cv2.warpAffine(mt.astype(np.uint8), M, (mt.shape[1], mt.shape[0]), flags=cv2.INTER_NEAREST).astype(bool)
    return w, float(s), M

def iou(a, b):
    u = (a | b).sum()
    return float((a & b).sum() / u) if u else 0.0

def measure(g, kind, panel, is_fig):
    """features of one panel"""
    thr = INK_THR[kind]
    m = silhouette(g, panel['window'], seal=not is_fig); bb = bbox(m)
    f = {'ok': bb is not None}
    if bb is None: return f, m
    H = bb[3] - bb[1] + 1; W = bb[2] - bb[0] + 1
    f.update(bbox=bb, H=H, W=W, aspect_all=W / H)
    if is_fig:
        ns = head_split(m, bb, True, is_fig)
    else:
        # head panels: the sheet crops heads at the shoulders, so a head-only trace ends elsewhere. Use a nominal head box instead: top of the
        # silhouette, width = widest row in the top 55%, height = 1.2 x width. Everything (fit, IoU, face fractions) is relative to it.
        wp0 = width_profile(m, bb[1], bb[3]); top_rows = wp0[:int(H * 0.55)]
        wi = int(np.argmax(top_rows)); xs_w = np.where(m[bb[1] + wi])[0]
        f['head_cx'] = float((xs_w.min() + xs_w.max()) / 2); f['head_w_px'] = float(top_rows[wi])
        ns = min(bb[3], bb[1] + int(round(1.2 * f['head_w_px'])))
    hb = [bb[0], bb[1], bb[2], ns]
    # head box = silhouette above the neck row
    hm = m.copy(); hm[ns + 1:] = False; hbb = bbox(hm)
    if not is_fig: hbb = [hbb[0], hbb[1], hbb[2], ns]
    f['neck_row'] = ns; f['head_bbox'] = hbb
    f['head_w'] = hbb[2] - hbb[0] + 1; f['head_h'] = hbb[3] - hbb[1] + 1
    f['head_aspect'] = f['head_w'] / f['head_h']
    if not is_fig: f['head_aspect'] = f['head_w_px'] / max(1, f['H'])  # not used for gating; kept for the record
    f['head_fig'] = f['head_h'] / H
    f['line_px'] = line_weight(g, m, thr)
    f['line_rel'] = (f['line_px'] / H) if f['line_px'] else None
    f['line_rel_head'] = (f['line_px'] / f['head_h']) if f['line_px'] else None
    if is_fig:
        wp = width_profile(m, bb[1], bb[3])
        sh = wp[int(H * 0.30):int(H * 0.42)]
        f['shoulder_w'] = float(sh.max()) / H
        f['hip_w'] = float(wp[int(H * 0.55):int(H * 0.65)].max()) / H
        f['arm_t'] = arm_thickness(g, m, bb, thr); f['arm_t'] = f['arm_t'] / H if f['arm_t'] else None
        f['hand_bottom'] = hand_bottom(m, bb)
        f['neck_w'] = float(wp[max(0, ns - bb[1] - 3):ns - bb[1] + 3].mean()) / f['head_w']
    f.update({'face_' + k: v for k, v in face_features(g, m, hbb, thr).items()})
    return f, m

def head_fit(fr, ft, mt):
    """scale by head width, align top + head centre, return (matrix)"""
    s = fr['head_w_px'] / ft['head_w_px']
    br, bt = fr['bbox'], ft['bbox']
    M = np.array([[s, 0, fr['head_cx'] - ft['head_cx'] * s], [0, s, br[1] - bt[1] * s]], np.float32)
    return s, M

def compare_panel(gr, gt, kind, panel, is_fig):
    thr = INK_THR[kind]
    fr, mr = measure(gr, kind, panel, is_fig); ft, mt = measure(gt, kind, panel, is_fig)
    res = {'ref': fr, 'test': ft}
    if not ft.get('ok'):
        res['iou'] = 0.0; return res, mr, mt, mt
    if is_fig:
        w, s, M = fit_masks(mr, mt, 'feet')
        cutr = mr
    else:
        s, M = head_fit(fr, ft, mt)
        w = cv2.warpAffine(mt.astype(np.uint8), M, (mt.shape[1], mt.shape[0]), flags=cv2.INTER_NEAREST).astype(bool)
        cut = fr['head_bbox'][3] + 1
        mr = mr.copy(); mr[cut:] = False; w[cut:] = False
    res['fit_scale'] = s
    res['iou'] = iou(mr, w)
    res['iou_abs'] = iou(mr, mt)
    inkr = (gr < thr) & mr
    inkt = cv2.warpAffine(((gt < thr) & (mt if is_fig else w if False else mt)).astype(np.uint8), M, (mt.shape[1], mt.shape[0]), flags=cv2.INTER_NEAREST).astype(bool)
    if not is_fig: inkt[fr['head_bbox'][3] + 1:] = False
    H = fr['H'] if is_fig else fr['head_bbox'][3] - fr['head_bbox'][1] + 1
    res['chamfer_rel'] = chamfer(inkr, inkt) / H
    res['head_iou'] = res['iou']
    a = ink_heat(gr, mr, fr['head_bbox'], thr); b = ink_heat(gt, mt, ft['head_bbox'], thr)
    res['face_heat_corr'] = corr(a, b)
    res['M'] = M.tolist()
    return res, mr, mt, w
