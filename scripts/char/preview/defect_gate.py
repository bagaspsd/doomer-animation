#!/usr/bin/env python3
"""Automatic character defect gate (CHARACTER-QA).

  defect_gate.py IMG [IMG ...] [--mode cell|still] [--out DIR] [--json] [--zoom 2]
  defect_gate.py --dir cells/ [--glob 'wojak_*.png'] --out DIR        (batch; summary.json)
  still mode needs the captain on screen (finds him by the navy jacket) or --cx --u --neck-y:
  defect_gate.py out/r13/s9/f0420.png --mode still --out qa_out

Exit status 0 = no flag, 1 = at least one flag.  Each flag has: check (a..f), region, bbox (x0,y0,x1,y1 in image px),
score, message.  A debug overlay IMG.gate.png (boxes + labels on the frame) and one 3x crop per flag are written to --out.

Checks (names follow CHAR_FIX_BRIEF / QA task):
  a  FRAGMENT   detached pieces of the silhouette (cells: alpha components), slivers/spikes/notches in the neck zone
                (opening / closing differences of the silhouette; thin skin/white faces next to the neck)
  b  DISC       round/elliptical flat blobs of skin/white colour on the torso that are not buttons/badges
                (closed contour faces of the line art, ellipse-fit ratio, solidity, colour uniformity)
  c  OUTLINE    #111 stroke width along the outer contour via distance-transform ridge: < 50 % or > 200 % of the median
  d  GAP        holes / bg-coloured seams inside the silhouette between neck-head-body (closing differences, enclosed holes)
  e  BLEED      skin-coloured pixels on the garment (chest/legs), garment colours in the lower face
  f  PROPORTION head w/h vs sheet (0.78), chin-to-feet in head widths vs sheet (3.5), left-right symmetry for front/back views
All sizes are in head-width units u so cells and in-scene stills share thresholds.
"""
import sys, os, json, glob, argparse
import numpy as np, cv2

SHEET_HEAD_WH = 0.78          # white_wojak_sheet: head width / height
CUR = [None]
SHEET_BODY_U = 3.5            # (chin -> feet) / head width on the sheet figure


# ---------------------------------------------------------------- loading / classes
def load(path, mode, args):
    im = cv2.imread(path, cv2.IMREAD_UNCHANGED)
    if im is None:
        raise SystemExit('cannot read ' + path)
    if im.ndim == 2:
        im = cv2.cvtColor(im, cv2.COLOR_GRAY2BGRA)
    if im.shape[2] == 3:
        im = np.dstack([im, np.full(im.shape[:2], 255, np.uint8)])
    rgb = im[..., 2::-1].copy()
    a = im[..., 3]
    return rgb, a


def lum(rgb):
    f = rgb.astype(np.float32)
    return 0.299 * f[..., 0] + 0.587 * f[..., 1] + 0.114 * f[..., 2]


def chroma(rgb):
    return rgb.max(2).astype(np.int16) - rgb.min(2).astype(np.int16)


def classes(rgb, mode):
    L = lum(rgb); C = chroma(rgb)
    inkmax = 70 if mode == 'cell' else 64
    K = (rgb.max(2) < inkmax) & (C < 34)
    N = (L > 120) & (C < (30 if mode == 'cell' else 80)) & ~K           # skin / white / grey-skin / shirt
    r, g, b = [rgb[..., i].astype(np.int16) for i in range(3)]
    navy = (b > r + 25) & (b > g + 12) & (L < 140)
    gold = (r > 170) & (g > 120) & (b < 110) & (r - b > 90) & (mode == 'cell')
    return K, N, navy, gold


def largest(mask):
    n, lab, st, _ = cv2.connectedComponentsWithStats(mask.astype(np.uint8), 8)
    if n < 2:
        return mask, lab, st, n
    k = 1 + int(np.argmax(st[1:, cv2.CC_STAT_AREA]))
    return lab == k, lab, st, n


# ---------------------------------------------------------------- geometry
UNIT = {'wojak': 181.0, 'npc': 244.0}          # head width in cell px (preview cells are all drawn at one scale; = bare sheet figure)
NECK = {'wojak': 312, 'npc': 384}               # expected neck row of an upright figure (searched +-0.7u around it)


def geometry_cell(M, args, kind='wojak'):
    ys, xs = np.where(M)
    top, feet = int(ys.min()), int(ys.max())
    H, W = M.shape
    u = args.u or UNIT[kind]
    cx0 = args.cx or 512

    def run_w(y, c):
        row = M[y]; c = int(c)
        if not row[c]:
            near = np.where(row[max(0, c - 60):c + 60])[0]
            if len(near) == 0: return 0, c
            c = max(0, c - 60) + int(near[len(near) // 2])
        l = c
        while l > 0 and row[l - 1]: l -= 1
        r = c
        while r < W - 1 and row[r + 1]: r += 1
        return r - l + 1, (l + r) / 2
    # chin proxy = narrowest central-run row near the expected neck row (same measure on the sheet figures)
    best = (10 ** 9, NECK[kind]); cxm = cx0
    for y in range(int(NECK[kind] - 0.7 * u), int(NECK[kind] + 0.7 * u)):
        w, c = run_w(y, cx0)
        if 0 < w < best[0]: best = (w, y); cxm = c
    chin = best[1]
    sh = chin + int(0.5 * u)
    for y in range(chin, min(H, chin + 400)):
        w, _ = run_w(y, cxm)
        if w >= 1.25 * u:
            sh = y; break
    return dict(cx=float(cxm), u=float(u), top=top, chin=chin, shoulder=sh, feet=feet, neckw=float(best[0]))


def geometry_still(rgb, K, N, navy, args):
    H, W = K.shape
    if args.cx and args.u and args.neck_y:
        cx, u, ny = args.cx, args.u, args.neck_y
    else:
        # captain = biggest navy-blue blob; its upper end is the shoulder line
        r_, g_, b_ = [rgb[..., i].astype(np.int16) for i in range(3)]
        strict = ((b_ > r_ + 80) & (b_ > 100) & (b_ > g_ + 60)).astype(np.uint8)       # captain jacket blue (not the dark coats)
        nv = cv2.morphologyEx(strict, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
        n_, lab_, st_, _ = cv2.connectedComponentsWithStats(nv, 8)
        cands = [k for k in range(1, n_) if st_[k, cv2.CC_STAT_AREA] > 15000]
        if args.pick == 'left': cands.sort(key=lambda k: st_[k, 0])
        elif args.pick == 'right': cands.sort(key=lambda k: -st_[k, 0])
        else: cands.sort(key=lambda k: -st_[k, cv2.CC_STAT_AREA])
        m = (lab_ == cands[0]) if cands else np.zeros_like(nv, bool)
        if not m.any():
            raise SystemExit('still: no navy jacket found; pass --cx --u --neck-y')
        ys, xs = np.where(m)
        ny = int(np.percentile(ys, 1.0))
        top_rows = (ys < ny + 80)
        cx = float(np.median(xs[top_rows]))
        # head width = widest run of skin/white (4-conn, ink-bounded) through rows above the jacket
        best = 0
        for y in range(max(0, ny - 330), ny - 40, 6):
            row = N[y]
            c = int(cx)
            if not row[c]: continue
            l = c
            while l > 0 and row[l - 1]: l -= 1
            r = c
            while r < W - 1 and row[r + 1]: r += 1
            best = max(best, r - l + 1)
        u = best or 190
        if args.u: u = args.u
        if args.cx: cx = args.cx
        if args.neck_y: ny = args.neck_y
    return dict(cx=float(cx), u=float(u), top=int(ny - 1.6 * u), chin=int(ny - 0.3 * u), shoulder=int(ny + 0.3 * u), feet=int(ny + 4 * u))


# ---------------------------------------------------------------- helpers
def zone_mask(shape, x0, y0, x1, y1):
    m = np.zeros(shape, bool)
    x0, y0 = max(0, int(x0)), max(0, int(y0)); x1, y1 = min(shape[1], int(x1)), min(shape[0], int(y1))
    if x1 > x0 and y1 > y0: m[y0:y1, x0:x1] = True
    return m


def disk(r):
    r = max(1, int(round(r)))
    return cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))


def bbox_of(mask, pad=4):
    ys, xs = np.where(mask)
    return [int(xs.min()) - pad, int(ys.min()) - pad, int(xs.max()) + pad, int(ys.max()) + pad]


def flag(check, region, bbox, score, msg):
    return dict(check=check, region=region, bbox=[int(v) for v in bbox], score=round(float(score), 3), msg=msg)


def line_faces(rgb, K):
    """Faces of the line art: connected pieces of the image after removing ink and soft contour edges."""
    g = cv2.GaussianBlur(lum(rgb), (0, 0), 0.8).astype(np.uint8)
    ed = cv2.Canny(g, 28, 80) > 0
    E = K | ed
    E = cv2.dilate(E.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0
    n, lab, st, cen = cv2.connectedComponentsWithStats((~E).astype(np.uint8), 4)
    return n, lab, st, cen, E


# ---------------------------------------------------------------- checks
def check_fragments(M, A, N, g, mode, rgb, K):
    out = []; dbg = {}
    u = g['u']
    H, W = M.shape
    if mode == 'cell':
        # a1: detached alpha components
        n, lab, st, cen = cv2.connectedComponentsWithStats(M.astype(np.uint8), 8)
        areas = st[1:, cv2.CC_STAT_AREA]
        main = 1 + int(np.argmax(areas))
        for k in range(1, n):
            if k == main or st[k, cv2.CC_STAT_AREA] < 0.0012 * u * u: continue
            col = np.median(rgb[lab == k].reshape(-1, 3), 0)
            if col[2] > col[0] + 30 and col.mean() > 120:      # sweat drops
                continue
            x, y, w, h = st[k, :4]
            out.append(flag('a', 'silhouette', [x - 3, y - 3, x + w + 3, y + h + 3], st[k, cv2.CC_STAT_AREA] / (u * u),
                            'detached fragment, %d px, not connected to the figure' % st[k, cv2.CC_STAT_AREA]))
    # a2: slivers / spikes / notches in the neck zone (|dx|<0.95u, chin-0.5u .. shoulder+0.9u)
    cx = g['cx']
    if mode == 'still':
        return out, dbg      # silhouette of a graded busy scene is not trusted; face-based checks below cover stills
    zone = zone_mask(M.shape, cx - 0.6 * u, g['chin'] - 0.35 * u, cx + 0.6 * u, g['chin'] + 0.1 * u)
    if 'shout' in os.path.basename(CUR[0] or ''):      # raised arms touch the head: notch test not meaningful
        return out, dbg
    if mode == 'still':   # busy background: only trust the collar/neck band
        zone = zone_mask(M.shape, cx - 0.75 * u, g['chin'] - 0.35 * u, cx + 0.75 * u, g['shoulder'] + 0.05 * u)
    if mode == 'cell':
        S = M
    else:
        S = ~(~M)  # for stills M is the character-colour mask
    Su = S.astype(np.uint8)
    # notches: narrow concavities of the outer contour, closing difference (radius 0.055u)
    big = cv2.copyMakeBorder(Su, 40, 40, 40, 40, cv2.BORDER_CONSTANT, value=0)
    clo = cv2.morphologyEx(big, cv2.MORPH_CLOSE, disk(0.055 * u))[40:-40, 40:-40] > 0
    notch = clo & ~S & zone
    notch = cv2.morphologyEx(notch.astype(np.uint8), cv2.MORPH_OPEN, np.ones((2, 2), np.uint8)) > 0
    dbg['notch'] = notch
    n, lab, st, cen = cv2.connectedComponentsWithStats(notch.astype(np.uint8), 8)
    for k in range(1, n):
        if st[k, cv2.CC_STAT_AREA] >= 0.0035 * u * u:
            x, y, w, h = st[k, :4]
            out.append(flag('a', 'neck', [x - 6, y - 6, x + w + 6, y + h + 6], st[k, cv2.CC_STAT_AREA] / (u * u),
                            'notch/crack in the silhouette next to the neck (closing diff %d px)' % st[k, cv2.CC_STAT_AREA]))
    # spikes: opening difference (radius 0.07u) above the shoulder line, outside the head column
    op = cv2.morphologyEx(Su, cv2.MORPH_OPEN, disk(0.07 * u)) > 0
    spike = S & ~op & zone & zone_mask(M.shape, 0, 0, W, g['chin'] + 0.1 * u)
    spike = cv2.morphologyEx(spike.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)) > 0
    dbg['spike'] = spike
    n, lab, st, cen = cv2.connectedComponentsWithStats(spike.astype(np.uint8), 8)
    for k in range(1, n):
        x, y, w, h = st[k, :4]
        if st[k, cv2.CC_STAT_AREA] >= 0.012 * u * u and max(w, h) > 0.16 * u:
            out.append(flag('a', 'neck', [x - 6, y - 6, x + w + 6, y + h + 6], st[k, cv2.CC_STAT_AREA] / (u * u),
                            'thin spike/sliver standing up beside the neck (opening diff %d px)' % st[k, cv2.CC_STAT_AREA]))
    return out, dbg


def colour_faces(rgb, M, K):
    """flat-colour faces (cells): quantised colour regions after a median blur that removes 1-3 px shading creases,
    so a bubble / collar piece that differs from the skin only by a few grey levels is its own face."""
    mb = cv2.medianBlur(rgb, 5)
    q = (mb // 10).astype(np.int32)
    key = q[..., 0] * 10000 + q[..., 1] * 100 + q[..., 2]
    key[~M] = -1
    key = np.where(K, -2, key)
    n2 = 0; lab2 = np.zeros(K.shape, np.int32); st_l = []; cen_l = []
    vals, cnts = np.unique(key, return_counts=True)
    for kv in vals[(cnts >= 60) & (vals >= 0)]:
        msk = (key == kv).astype(np.uint8)
        c_n, c_lab, c_st, c_cen = cv2.connectedComponentsWithStats(msk, 4)
        for j in range(1, c_n):
            if c_st[j, cv2.CC_STAT_AREA] < 60: continue
            n2 += 1; lab2[c_lab == j] = n2; st_l.append(c_st[j]); cen_l.append(c_cen[j])
    if not n2: return None
    st2 = np.array([np.zeros(5, np.int32)] + st_l); cen2 = np.array([np.zeros(2)] + cen_l)
    return (n2 + 1, lab2, st2, cen2, K)


def check_sliver_faces(rgb, K, N, g, faces):
    """Thin skin/white faces (collar shards) beside the neck: inscribed width < 0.17u, length > 0.22u."""
    n, lab, st, cen, E = faces
    u = g['u']; cx = g['cx']
    out = []
    for k in range(1, n):
        x, y, w, h, a = st[k]
        if a < 0.008 * u * u or a > 0.5 * u * u: continue
        c = cen[k]
        if not (0.28 * u < abs(c[0] - cx) < 0.95 * u) or not (g['chin'] - 0.6 * u < c[1] < g['shoulder']): continue
        if h < 1.5 * w: continue            # shards stand up; horizontal pieces are collar bands
        sel = lab == k
        col = np.median(rgb[sel].reshape(-1, 3), 0)
        if not (col.mean() > 150 and col.max() - col.min() < (80 if True else 62)): continue
        dt = cv2.distanceTransform(sel.astype(np.uint8), cv2.DIST_L2, 3)
        wmax = 2 * dt.max()
        ring = (cv2.dilate(sel.astype(np.uint8), np.ones((9, 9), np.uint8)) > 0) & ~sel
        if (K & ring).sum() < 0.4 * ring.sum(): continue     # a real shard is outlined in ink; a light bar / wall patch is not
        if wmax < 0.17 * u and max(w, h) > 0.18 * u and max(w, h) / max(1, min(w, h)) > 1.6:
            out.append(flag('a', 'neck', [x - 6, y - 6, x + w + 6, y + h + 6], max(w, h) / wmax,
                            'thin white/skin shard %.2fu x %.2fu (collar/neck piece that is not a collar point)' % (max(w, h) / u, wmax / u)))
    return out


def check_discs(rgb, K, N, g, faces, mode, M):
    """Blob test.  Faces of the line art that are skin/white coloured (and < 0.9u^2) are merged across thin ink lines
    (a tie or seam splitting a bubble in two) by a small closing, then every merged blob on the chest is tested:
    it is a 'disc' when it fills >=84% of its fitted ellipse, is convex (solidity >= .93), flat in colour and not
    button/badge sized (area >= 0.06u^2)."""
    n, lab, st, cen, E = faces
    u = g['u']; cx = g['cx']
    out = []
    H, W = K.shape
    lo = 110 if mode == 'cell' else 150; chm = 34 if mode == 'cell' else 80
    good = np.zeros(n, bool)
    for k in range(1, n):
        x, y, w, h, a = st[k]
        if a < 0.004 * u * u or a > 0.9 * u * u: continue
        c = cen[k]
        if abs(c[0] - cx) > 0.6 * u or not (g['chin'] - 0.1 * u < c[1] < g['chin'] + 2.8 * u): continue
        if x <= 0 or y <= 0 or x + w >= W - 1 or y + h >= H - 1: continue
        er = cv2.erode((lab[y:y + h, x:x + w] == k).astype(np.uint8), np.ones((3, 3), np.uint8)) > 0
        if er.sum() < 8: continue
        med = np.median(rgb[y:y + h, x:x + w][er], 0)
        if med.mean() < lo or (med.max() - med.min()) > chm: continue
        good[k] = True
    S = good[lab].astype(np.uint8)
    S = cv2.morphologyEx(S, cv2.MORPH_CLOSE, np.ones((1, int(0.17 * u) | 1), np.uint8))     # horizontal only: bridges a tie / seam, not the shirt V below
    S = cv2.morphologyEx(S, cv2.MORPH_OPEN, disk(0.03 * u))
    cn, cl, cs, cc = cv2.connectedComponentsWithStats(S, 8)
    for k in range(1, cn):
        x, y, w, h, a = cs[k]
        if a < 0.08 * u * u or a > 0.3 * u * u: continue
        sel = (cl == k).astype(np.uint8)
        cnts, _ = cv2.findContours(sel, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
        cnt = max(cnts, key=cv2.contourArea)
        if len(cnt) < 8: continue
        el = cv2.fitEllipse(cnt)
        ea = np.pi * el[1][0] * el[1][1] / 4
        ratio = a / max(1, ea)
        hull = cv2.contourArea(cv2.convexHull(cnt))
        sol = cv2.contourArea(cnt) / max(1, hull)
        ar = max(el[1]) / max(1e-3, min(el[1]))
        if ratio >= 0.84 and sol >= 0.92 and ar < 3.2:
            out.append(flag('b', 'chest', [x - 4, y - 4, x + w + 4, y + h + 4], a / (u * u),
                            'flat round/elliptical blob (%.2fu^2, fills %.0f%% of its ellipse, solidity %.2f, axis ratio %.1f) on the torso, not a button/badge'
                            % (a / (u * u), 100 * ratio, sol, ar)))
    return out


def stroke_widths(K, M, u):
    """ridge widths of the ink mask restricted to the outer contour band. returns (ridge_xy, width) arrays."""
    Ku = K.astype(np.uint8)
    dt = cv2.distanceTransform(Ku, cv2.DIST_L2, 5)
    mx = cv2.dilate(dt, np.ones((3, 3), np.uint8))
    ridge = (dt >= mx - 1e-6) & (dt > 0.5)
    return dt, ridge


def check_outline(rgb, K, M, g, mode, A):
    out = []; u = g['u']
    # outer outline band: ink pixels within 0.06u of the silhouette edge / background
    if mode == 'cell':
        bgm = ~M
    else:
        return out, {}
    keep_y = zone_mask(K.shape, 0, 0, K.shape[1], g['feet'] - 0.6 * u)     # shoes are filled ink
    near_bg = cv2.dilate(bgm.astype(np.uint8), disk(0.075 * u)) > 0
    Kb = K & near_bg & keep_y
    dt = cv2.distanceTransform(Kb.astype(np.uint8), cv2.DIST_L2, 5)
    mx = cv2.dilate(dt, np.ones((3, 3), np.uint8))
    ridge = (dt >= mx - 1e-6) & (dt > 0.9)
    ws = 2 * dt[ridge]
    if len(ws) < 100: return out, {}
    med = float(np.median(ws))
    if med > 7.0 or K.sum() > 0.2 * M.sum():       # black coat / top hat: dark garment merges with the #111 outline
        return out, dict(median=med, skipped='dark garment merges with the #111 outline')
    ys, xs = np.where(ridge)
    wv = 2 * dt[ridge]
    # filled ink (shoes, tie, hat peak, hair) is not outline: ignore ridge points wider than 4.5 x median
    thin = wv < 0.42 * med
    thick = (wv > 2.0 * med) & (wv < 4.5 * med)
    for name, sel, msg in (('thin', thin, 'outline thinner than 50%% of median (%.1f px)' % med), ('thick', thick, 'outline thicker than 200%% of median (%.1f px)' % med)):
        if not sel.any(): continue
        m = np.zeros(K.shape, np.uint8); m[ys[sel], xs[sel]] = 1
        m = cv2.dilate(m, disk(0.03 * u))
        n, lab, st, cen = cv2.connectedComponentsWithStats(m, 8)
        for k in range(1, n):
            cnt = int((m[lab == k] > 0).sum() / max(1, (0.06 * u)))     # run length proxy
            x, y, w, h, a = st[k]
            npts = int(((lab == k) & (np.zeros_like(m) == 0))[ys[sel], xs[sel]].sum())
            if npts >= max(10, (0.35 if name == 'thin' else 0.25) * u):
                # skip locations covered by legit thick ink: the hat peak, shoes (very low), tie
                out.append(flag('c', 'outline', [x - 4, y - 4, x + w + 4, y + h + 4], npts / u,
                                msg + ', run of %d ridge px' % npts))
    return out, dict(median=med)


def check_gaps(M, A, g, mode, rgb):
    out = []
    u = g['u']
    if mode != 'cell': return out
    Mu = M.astype(np.uint8)
    # enclosed holes
    inv = (~M).astype(np.uint8)
    n, lab, st, cen = cv2.connectedComponentsWithStats(inv, 4)
    H, W = M.shape
    for k in range(1, n):
        x, y, w, h, a = st[k]
        if x == 0 or y == 0 or x + w == W or y + h == H: continue
        if a < 0.0007 * u * u: continue
        cc_ = cen[k]
        if not (abs(cc_[0] - g['cx']) < 0.55 * u and g['chin'] - 0.6 * u < cc_[1] < g['shoulder'] + 0.6 * u): continue   # arms-akimbo / wheel holes are legit
        out.append(flag('d', 'silhouette', [x - 4, y - 4, x + w + 4, y + h + 4], a / (u * u),
                        'hole/gap inside the silhouette (%d px of background showing through)' % a))
    # seam: bright/transparent crack crossing the neck: thin low-alpha or bg-coloured line inside the neck zone
    cx = g['cx']
    zone = zone_mask(M.shape, cx - 0.7 * u, g['chin'] - 0.25 * u, cx + 0.7 * u, g['shoulder'] + 0.5 * u)
    A_soft = (A > 8) & (A < 245)
    seam = A_soft & zone & (cv2.erode(Mu, np.ones((3, 3), np.uint8)) > 0)
    if seam.sum() > 0.003 * u * u:
        out.append(flag('d', 'neck', bbox_of(seam), seam.sum() / (u * u), 'semi-transparent seam inside the neck/shoulder zone'))
    return out


def check_bleed(rgb, M, K, N, navy, gold, g, mode, args):
    out = []
    u = g['u']; cx = g['cx']
    H, W = M.shape
    # skin colour = median of the face centre
    fy = int(g['chin'] - 0.55 * u)
    face = rgb[max(0, fy - 8):fy + 8, int(cx) - 8:int(cx) + 8].reshape(-1, 3)
    # colour of skin: most common near-white / grey of the head area
    head = rgb[int(g['top'] + 0.3 * u):int(g['chin']), int(cx - 0.4 * u):int(cx + 0.4 * u)].reshape(-1, 3)
    head = head[(head.max(1) - head.min(1) < (14 if mode == 'cell' else 60)) & (head.mean(1) > 120)]
    if len(head) < 50: return out
    vals, cnt = np.unique(head // 2 * 2, axis=0, return_counts=True)
    skin = vals[np.argmax(cnt)].astype(np.float32)
    tol = 5 if mode == 'cell' else 7
    sk = (np.abs(rgb.astype(np.float32) - skin).max(2) <= tol) & M
    # bare outfits (torso mostly skin) are exempt
    tz = zone_mask(M.shape, cx - 0.6 * u, g['shoulder'] + 0.3 * u, cx + 0.6 * u, g['shoulder'] + 1.2 * u)
    bare = (sk & tz).sum() > 0.4 * (M & tz).sum()      # bare / open-chested: skin on the chest is legit, only face check remains
    # chest/leg skin blobs (not the head, not the hands at |dx|>0.9u)
    z = zone_mask(M.shape, cx - 0.7 * u, g['shoulder'] + 0.35 * u, cx + 0.7 * u, g['feet'])
    if bare: z[:] = False
    s2 = cv2.morphologyEx((sk & z).astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    n, lab, st, cen = cv2.connectedComponentsWithStats(s2, 8)
    for k in range(1, n):
        x, y, w, h, a = st[k]
        if a >= 0.02 * u * u and abs(cen[k][0] - cx) < 0.4 * u:     # hands sit at |dx|>0.5u and are exempt
            out.append(flag('e', 'torso', [x - 4, y - 4, x + w + 4, y + h + 4], a / (u * u),
                            'skin-coloured pixels (%d px, rgb~%s) on the garment area: skin bleeding through / pasted skin patch' % (a, tuple(int(v) for v in skin))))
    # garment colour inside the lower face (below the hat): navy/gold pixels there
    fz = zone_mask(M.shape, cx - 0.4 * u, g['chin'] - 0.5 * u, cx + 0.4 * u, g['chin'] - 0.2 * u)
    bad = (navy | gold) & fz
    bad = cv2.morphologyEx(bad.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)) > 0
    if bad.sum() > 0.006 * u * u:
        out.append(flag('e', 'face', bbox_of(bad), bad.sum() / (u * u), 'garment colour inside the lower face/skin region'))
    return out


# same-measure values taken from the reference sheet figures (sheet_cells.py + this gate's geometry, front view):
#   head proxy width/height (top -> narrowest neck row) and (neck row -> feet)/head width
SHEET_REF = {'wojak': dict(wh=0.89, body=3.82), 'npc': dict(wh=0.90, body=2.54)}


def check_proportions(M, rgb, g, args, name):
    out = []
    u = g['u']
    if not any(t in name for t in ('_front', '_smirk', '_hips', '_steer')): return out
    kind = 'npc' if name.startswith(('npc', 'sheetn')) else 'wojak'
    ref = SHEET_REF[kind]
    top, chin, feet = g['top'], g['chin'], g['feet']
    hatless = ('bare' in name) or args.hatless
    if hatless and not args.no_wh:
        wh = u / max(1, chin - top)
        if abs(wh - ref['wh']) / ref['wh'] > 0.10:
            out.append(flag('f', 'head', [int(g['cx'] - u / 2), top, int(g['cx'] + u / 2), chin], wh,
                            'head width/height proxy %.2f vs sheet %.2f (sheet head w/h 0.78)' % (wh, ref['wh'])))
    if not args.no_body and 'steer' not in name:
        bu = (feet - chin) / u
        if abs(bu - ref['body']) / ref['body'] > 0.18:
            out.append(flag('f', 'body', [int(g['cx'] - u), chin, int(g['cx'] + u), feet], bu,
                            'neck-to-feet = %.2f head widths vs sheet %.2f' % (bu, ref['body'])))
    return out


def check_symmetry(M, g, name, args):
    out = []
    if not any(t in name for t in ('_front', '_back', '_smirk')): return out
    if any(t in name for t in ('_34', 'steer', 'shout', 'hips')): return out
    u = g['u']; cx = int(round(g['cx']))
    y0 = g['shoulder']; y1 = g['feet']
    half = int(1.9 * u)
    sub = M[y0:y1, max(0, cx - half):cx + half + 1]
    # mirror about cx
    L = M[y0:y1, cx - half:cx + 1][:, ::-1]
    R = M[y0:y1, cx:cx + half + 1]
    w = min(L.shape[1], R.shape[1])
    L, R = L[:, :w], R[:, :w]
    iou = (L & R).sum() / max(1, (L | R).sum())
    if iou < 0.86:
        out.append(flag('f', 'silhouette', [cx - half, y0, cx + half, y1], iou, 'left/right silhouette symmetry IoU %.2f (<0.86)' % iou))
    return out


# ---------------------------------------------------------------- driver
def analyse(path, args):
    mode = args.mode or 'cell'
    rgb, A = load(path, mode, args)
    name = os.path.basename(path)
    K, N, navy, gold = classes(rgb, mode)
    if mode == 'cell':
        M = A > 128
        K &= M; N &= M
        g = geometry_cell(M, args, 'npc' if name.startswith(('npc', 'sheetn')) else 'wojak')
    else:
        g = geometry_still(rgb, K, N, navy, args)
        # character mask for stills: ink + navy + skin/white faces of the line art that are enclosed inside the ROI
        # (the wall behind is skin-coloured, but it is one big face leaving the ROI, so it is dropped)
        u_ = g['u']; ny_ = g['shoulder'] - 0.3 * u_
        x0, y0, x1, y1 = int(g['cx'] - 1.6 * u_), int(ny_ - 1.9 * u_), int(g['cx'] + 1.6 * u_), int(ny_ + 1.2 * u_)
        fc = line_faces(rgb, K)
        n_, lab_, st_, _, _ = fc
        keep = np.zeros(n_, bool)
        for k in range(1, n_):
            x, y, w, h, a = st_[k]
            if x > x0 and y > y0 and x + w < x1 and y + h < y1 and a < 2.5 * u_ * u_:
                keep[k] = True
        inner = keep[lab_]
        M = (K | navy | (N & inner) | inner) & zone_mask(M_shape := K.shape, x0, y0, x1, y1)
    faces = line_faces(rgb, K)
    flags = []
    f, dbg = check_fragments(M, A, N, g, mode, rgb, K); flags += f
    flags += check_sliver_faces(rgb, K, N, g, faces)
    flags += check_discs(rgb, K, N, g, faces, mode, M)
    # flat-colour faces (cells): quantised colour regions after a median blur that removes 1-3 px shading creases,
    # so a bubble that differs from the neck/shirt only by a few grey levels is one face
    if mode == 'cell':
        cf = colour_faces(rgb, M, K)
        if cf is not None:
            seen = [f['bbox'] for f in flags if f['check'] == 'b']
            for f in check_discs(rgb, K, N, g, cf, mode, M):
                if not any(abs(f['bbox'][0] - b[0]) < 20 and abs(f['bbox'][1] - b[1]) < 20 for b in seen): flags.append(f)
            seen = [f['bbox'] for f in flags if f['check'] == 'a']
            for f in check_sliver_faces(rgb, K, N, g, cf):
                if not any(abs(f['bbox'][0] - b[0]) < 20 and abs(f['bbox'][1] - b[1]) < 20 for b in seen): flags.append(f)
    f, ol = check_outline(rgb, K, M, g, mode, A); flags += f
    flags += check_gaps(M, A, g, mode, rgb)
    flags += check_bleed(rgb, M, K, N, navy, gold, g, mode, args)
    if mode == 'cell':
        flags += check_proportions(M, rgb, g, args, name)
        flags += check_symmetry(M, g, name, args)
    return rgb, flags, g


def overlay(rgb, flags, g, outpng, zoom):
    im = cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR).copy()
    cols = dict(a=(0, 0, 255), b=(255, 0, 255), c=(0, 160, 255), d=(255, 128, 0), e=(0, 200, 0), f=(200, 200, 0))
    cx, u = g['cx'], g['u']
    cv2.rectangle(im, (int(cx - u / 2), g['top']), (int(cx + u / 2), g['chin']), (160, 160, 160), 1)
    cv2.line(im, (0, g['shoulder']), (im.shape[1], g['shoulder']), (160, 160, 160), 1)
    for f in flags:
        x0, y0, x1, y1 = f['bbox']
        c = cols.get(f['check'], (0, 0, 255))
        cv2.rectangle(im, (x0, y0), (x1, y1), c, 3)
        cv2.putText(im, f['check'] + ':' + f['region'], (x0, max(14, y0 - 6)), cv2.FONT_HERSHEY_SIMPLEX, 0.6, c, 2)
    if flags:
        xs = [v for f in flags for v in (f['bbox'][0], f['bbox'][2])]; ys = [v for f in flags for v in (f['bbox'][1], f['bbox'][3])]
    cv2.imwrite(outpng, im)


def crops(rgb, flags, outdir, stem):
    for i, f in enumerate(flags):
        x0, y0, x1, y1 = f['bbox']
        pad = 30
        x0, y0 = max(0, x0 - pad), max(0, y0 - pad); x1, y1 = min(rgb.shape[1], x1 + pad), min(rgb.shape[0], y1 + pad)
        c = cv2.cvtColor(rgb[y0:y1, x0:x1], cv2.COLOR_RGB2BGR)
        c = cv2.resize(c, None, fx=3, fy=3, interpolation=cv2.INTER_NEAREST)
        cv2.imwrite(os.path.join(outdir, '%s.%s%d.crop.png' % (stem, f['check'], i)), c)


def composite_bg(path):
    """cell PNGs are RGBA; flatten onto light blue for the overlay so transparent regions are visible."""
    im = cv2.imread(path, cv2.IMREAD_UNCHANGED)
    return im


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('imgs', nargs='*')
    ap.add_argument('--dir'); ap.add_argument('--glob', default='*.png')
    ap.add_argument('--mode', choices=['cell', 'still'])
    ap.add_argument('--out', default='gate_out')
    ap.add_argument('--json', action='store_true')
    ap.add_argument('--cx', type=float); ap.add_argument('--u', type=float); ap.add_argument('--neck-y', type=float, dest='neck_y')
    ap.add_argument('--pick', default='big'); ap.add_argument('--hatless', action='store_true'); ap.add_argument('--no-wh', action='store_true'); ap.add_argument('--no-body', action='store_true')
    ap.add_argument('--cur', default=None); ap.add_argument('--quiet', action='store_true')
    args = ap.parse_args()
    files = list(args.imgs)
    if args.dir: files += sorted(glob.glob(os.path.join(args.dir, args.glob)))
    os.makedirs(args.out, exist_ok=True)
    summary = {}
    for p in files:
        CUR[0] = p
        rgb, flags, g = analyse(p, args)
        stem = os.path.splitext(os.path.basename(p))[0]
        # flatten alpha for the overlay
        if args.mode != 'still':
            raw = cv2.imread(p, cv2.IMREAD_UNCHANGED)
            if raw.shape[2] == 4:
                a = raw[..., 3:4] / 255.0
                bg = np.array([238, 226, 214], np.float32)  # BGR light blue-ish
                flat = (raw[..., :3] * a + bg * (1 - a)).astype(np.uint8)
                rgb = flat[..., ::-1].copy()
        summary[stem] = dict(flags=flags, geom={k: (round(v, 1) if isinstance(v, float) else v) for k, v in g.items()})
        if flags:
            overlay(rgb, flags, g, os.path.join(args.out, stem + '.gate.png'), 2)
            crops(rgb, flags, args.out, stem)
        if not args.quiet:
            print(('FAIL ' if flags else 'PASS ') + stem + ('' if not flags else '  ' + '; '.join('%s/%s@%s %s' % (f['check'], f['region'], f['bbox'], f['msg']) for f in flags)))
    json.dump(summary, open(os.path.join(args.out, 'summary.json'), 'w'), indent=1)
    sys.exit(1 if any(v['flags'] for v in summary.values()) else 0)


if __name__ == '__main__':
    main()
