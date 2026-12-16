#!/usr/bin/env python3
"""look_metrics.py - numeric 'world look' metrics for any mp4 / png / folder of pngs.
Usage: look_metrics.py INPUT [INPUT...] [--fps 2] [--json out.json] [--palettes docs/motion/palettes.json] [--palette-save name]
Needs numpy + opencv (cv2). Frames are resized to 1080 px wide before measuring so px numbers are 'at 1080 wide'.
Metrics (per frame, then median/p10/p90 over frames):
  outline_med/p90        : local thickness (px @1080w) of ink strokes: near-black (max channel<75) AND darker than surroundings; dark fills removed by a 36 px opening (inkmod.py)
  ink_thin/ink_mid/ink_thick : share of ridge samples with thickness <=4.5 / 4.5-9.5 / >9.5 px (background lines / props / characters)
  ink_cov                : fraction of pixels that are ink strokes
  bare_edge_frac         : share of strong luma edges (Canny 40/100) with NO ink stroke within 4 px (un-outlined objects)
  tone_colors90          : number of 12-level-quantised colours needed to cover 90% of pixels (cel = low, ~ band count x hues)
  luma_bands             : number of luma bins (of 16) holding >=2% of pixels after median blur (tone-band estimate)
  flat_frac              : fraction of pixels whose 5x5 luma range <= 6 (flat cel fill) ; rendered/gradient looks are low
  edge_density           : Canny(60,140) edge pixel fraction
  sat_mean/sat_p95       : HSV saturation 0-1 ; luma_p5/p50/p95 ; rms_contrast
  vignette               : mean luma of outer 12% border ring / mean luma of centre 50%
  grain_std              : std of (img - gaussian blur) inside flat regions (0-255 scale)
  blur_frac              : fraction of 32px tiles with Laplacian variance < 8 (out-of-focus / smooth)
  warm_cool              : mean(R)-mean(B) over lit (top-30% luma) pixels  vs shadow (bottom-30%): shadow_hue_shift = (B-R)shadow-(B-R)light
  pal_dist               : mean Lab distance from each frame k-means(8) colour to nearest colour of the reference palette (if --palettes and --palette-save/--pal-ref)
"""
import sys, os, json, glob, subprocess, argparse
import os as _os
for _v in ("OMP_NUM_THREADS","OPENBLAS_NUM_THREADS","MKL_NUM_THREADS"): _os.environ.setdefault(_v, "1")
import numpy as np, cv2
cv2.setNumThreads(1)
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import inkmod

def load_frames(p, fps, start=0, dur=None):
    if os.path.isdir(p):
        fs = sorted(glob.glob(p + '/*.png') + glob.glob(p + '/*.jpg'))
        for i, f in enumerate(fs): yield os.path.basename(f), cv2.imread(f)
    elif p.lower().endswith(('.png', '.jpg', '.jpeg')):
        yield os.path.basename(p), cv2.imread(p)
    else:
        pr = subprocess.run(['ffprobe','-v','error','-select_streams','v:0','-show_entries','stream=width,height','-of','csv=p=0',p],capture_output=True,text=True).stdout.strip().split(',')
        w, h = int(pr[0]), int(pr[1])
        W = 1080; H = int(round(h * W / w))
        proc = subprocess.Popen(['ffmpeg','-v','error']+(['-ss',str(start)] if start else [])+(['-t',str(dur)] if dur else [])+['-i',p,'-vf',f'fps={fps},scale={W}:{H}','-f','rawvideo','-pix_fmt','bgr24','-'],stdout=subprocess.PIPE)
        i = 0
        while True:
            b = proc.stdout.read(W*H*3)
            if len(b) < W*H*3: break
            yield f'{i/fps:.2f}s', np.frombuffer(b, np.uint8).reshape(H, W, 3).copy(); i += 1

def runs(mask, axis):
    m = mask if axis == 1 else mask.T
    m = np.pad(m.astype(np.int8), ((0,0),(1,1)))
    d = np.diff(m, axis=1)
    out = []
    for r in range(m.shape[0]):
        row = d[r]
        s = np.flatnonzero(row == 1); e = np.flatnonzero(row == -1)
        out.append((r, s, e - s))
    return out

def stroke_thickness(mask, maxw=30):
    """per-pixel thickness = min(H run, V run) at each ink pixel; returns array of per-run thickness samples."""
    H, W = mask.shape
    rh = np.zeros((H, W), np.float32); rv = np.zeros((H, W), np.float32)
    for r, s, l in runs(mask, 1):
        for a, n in zip(s, l): rh[r, a:a+n] = n
    for r, s, l in runs(mask, 0):
        for a, n in zip(s, l): rv[a:a+n, r] = n
    t = np.minimum(rh, rv)[mask]
    return t[(t > 0) & (t <= maxw)]

def frame_metrics(img, scale=0.5):
    H0, W0 = img.shape[:2]
    if W0 != 1080:
        img = cv2.resize(img, (1080, int(H0 * 1080 / W0)), interpolation=cv2.INTER_AREA)
    H, W = img.shape[:2]
    g = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY).astype(np.float32)
    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV).astype(np.float32)
    m = {}
    # ink strokes (inkmod): near-black thin strokes; dark FILLS (hull, hair, night walls) are removed by an opening, so wide shots are not confounded
    S = inkmod.ink_strokes(img)
    t = S['thick'][S['ridge']]
    if len(t) > 50:
        m.update(outline_med=float(np.median(t)), outline_p90=float(np.percentile(t, 90)),
                 ink_thin=float((t <= 4.5).mean()), ink_mid=float(((t > 4.5) & (t <= 9.5)).mean()), ink_thick=float((t > 9.5).mean()))
    else:
        m.update(outline_med=0.0, outline_p90=0.0, ink_thin=0.0, ink_mid=0.0, ink_thick=0.0)
    m['ink_cov'] = float(S['stroke'].mean())
    # bare edges: strong luma steps with no ink stroke within 4 px (objects drawn without an outline)
    gb = cv2.GaussianBlur(g, (0, 0), 1.0).astype(np.uint8)
    ed = cv2.Canny(gb, 40, 100) > 0
    near = cv2.dilate(S['stroke'].astype(np.uint8), np.ones((9, 9), np.uint8)) > 0
    m['bare_edge_frac'] = float((ed & ~near).sum() / max(ed.sum(), 1))
    m['strong_edge_density'] = float(ed.mean())
    # objects: closed regions bounded by ink (non-ink components of the closed ink mask), 0.1 %..50 % of the frame -> a drawn world has many, an empty sea/sky has few
    clo = cv2.morphologyEx(S['stroke'].astype(np.uint8), cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9)))
    nn, _, stt, _ = cv2.connectedComponentsWithStats((1 - clo).astype(np.uint8), connectivity=4)
    ar = stt[1:, cv2.CC_STAT_AREA] / float(H * W)
    m['n_objects'] = int(((ar >= 0.001) & (ar <= 0.5)).sum())
    m['inked_area_frac'] = float(ar[(ar >= 0.001) & (ar <= 0.5)].sum())
    # tone bands / colours
    mb = cv2.medianBlur(img, 5)
    q = (mb.astype(np.int32) * 12 // 256)
    key = q[..., 0] * 144 + q[..., 1] * 12 + q[..., 2]
    cnt = np.sort(np.bincount(key.ravel(), minlength=1728))[::-1]
    m['tone_colors90'] = int(np.searchsorted(np.cumsum(cnt) / cnt.sum(), 0.9) + 1)
    gm = cv2.cvtColor(mb, cv2.COLOR_BGR2GRAY)
    hist = np.bincount((gm // 16).ravel(), minlength=16) / gm.size
    m['luma_bands'] = int((hist >= 0.02).sum())
    rng = cv2.dilate(g, np.ones((5, 5), np.uint8)) - cv2.erode(g, np.ones((5, 5), np.uint8))
    flat = rng <= 6
    m['flat_frac'] = float(flat.mean())
    m['edge_density'] = float((cv2.Canny(cv2.GaussianBlur(gm, (0, 0), 1), 60, 140) > 0).mean())
    s = hsv[..., 1] / 255.0
    m['sat_mean'] = float(s.mean()); m['sat_p95'] = float(np.percentile(s, 95))
    p5, p50, p95 = np.percentile(g, [5, 50, 95]); m.update(luma_p5=float(p5), luma_p50=float(p50), luma_p95=float(p95), rms_contrast=float(g.std()))
    b = int(min(H, W) * 0.12)
    ring = np.ones((H, W), bool); ring[b:-b, b:-b] = False
    cen = np.zeros((H, W), bool); cen[H//4:3*H//4, W//4:3*W//4] = True
    m['vignette'] = float(g[ring].mean() / max(g[cen].mean(), 1e-3))
    hp = g - cv2.GaussianBlur(g, (0, 0), 2)
    fl = cv2.erode(flat.astype(np.uint8), np.ones((5, 5), np.uint8)).astype(bool)
    m['grain_std'] = float(hp[fl].std()) if fl.sum() > 500 else float('nan')
    lap = cv2.Laplacian(cv2.resize(g, None, fx=.5, fy=.5, interpolation=cv2.INTER_AREA), cv2.CV_32F)
    th = 16; hh, ww = lap.shape[0] // th, lap.shape[1] // th
    tiles = lap[:hh*th, :ww*th].reshape(hh, th, ww, th).var(axis=(1, 3))
    m['blur_frac'] = float((tiles < 8).mean())
    lo, hi = g <= np.percentile(g, 30), g >= np.percentile(g, 70)
    bgr = img.astype(np.float32)
    rb = lambda k: float((bgr[..., 2][k] - bgr[..., 0][k]).mean())
    m['warm_light'] = rb(hi); m['warm_shadow'] = rb(lo); m['shadow_hue_shift'] = rb(lo) - rb(hi)
    # palette
    small = cv2.resize(img, (108, 192), interpolation=cv2.INTER_AREA)
    lab = cv2.cvtColor(small, cv2.COLOR_BGR2LAB).reshape(-1, 3).astype(np.float32)
    lab[:, 0] *= 100 / 255; lab[:, 1:] -= 128
    cr = (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 15, 1.0)
    _, lbl, cen_ = cv2.kmeans(lab, 8, None, cr, 2, cv2.KMEANS_PP_CENTERS, )
    w = np.bincount(lbl.ravel(), minlength=8) / len(lbl)
    m['_pal'] = [(cen_[i].tolist(), float(w[i])) for i in np.argsort(-w)]
    return m

def lab_to_hex(l):
    px = np.array([[[l[0] * 255 / 100, l[1] + 128, l[2] + 128]]], np.float32).clip(0, 255).astype(np.uint8)
    b, g, r = cv2.cvtColor(px, cv2.COLOR_LAB2BGR)[0, 0]
    return '#%02x%02x%02x' % (r, g, b)

def pal_dist(pal, ref):
    """pal, ref: lists of (lab, weight). weighted mean nearest-colour Lab distance, symmetric."""
    A = np.array([p[0] for p in pal]); wa = np.array([p[1] for p in pal])
    B = np.array([p[0] for p in ref]); wb = np.array([p[1] for p in ref])
    D = np.linalg.norm(A[:, None] - B[None], axis=2)
    return float(0.5 * ((D.min(1) * wa).sum() / wa.sum() + (D.min(0) * wb).sum() / wb.sum()))

def summarize(rows):
    keys = [k for k in rows[0] if not k.startswith('_')]
    out = {}
    for k in keys:
        v = np.array([r[k] for r in rows], float); v = v[~np.isnan(v)]
        out[k] = dict(med=float(np.median(v)), p10=float(np.percentile(v, 10)), p90=float(np.percentile(v, 90))) if len(v) else None
    allp = []
    for r in rows: allp += r['_pal']
    # merge palettes: cluster all frame colours
    A = np.array([p[0] for p in allp], np.float32); wt = np.array([p[1] for p in allp], np.float32)
    k = min(12, len(A))
    big = np.repeat(A, np.maximum((wt * 100).astype(int), 1), axis=0)
    _, lbl, cen_ = cv2.kmeans(big, k, None, (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 30, 0.5), 3, cv2.KMEANS_PP_CENTERS)
    ww = np.bincount(lbl.ravel(), minlength=k) / len(lbl)
    out['_palette'] = [dict(hex=lab_to_hex(cen_[i]), lab=cen_[i].tolist(), w=float(ww[i])) for i in np.argsort(-ww)]
    return out

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('inputs', nargs='+'); ap.add_argument('--fps', type=float, default=2)
    ap.add_argument('--json'); ap.add_argument('--palettes'); ap.add_argument('--ref', help='palette name in --palettes to measure distance to')
    ap.add_argument('--per-frame', action='store_true'); ap.add_argument('--start', type=float, default=0); ap.add_argument('--dur', type=float, default=None)
    a = ap.parse_args()
    pals = json.load(open(a.palettes)) if a.palettes and os.path.exists(a.palettes) else {}
    res = {}
    for p in a.inputs:
        rows, names = [], []
        for n, im in load_frames(p, a.fps, a.start, a.dur):
            if im is None: continue
            r = frame_metrics(im); rows.append(r); names.append(n)
            if a.per_frame: print(n, {k: round(v, 3) for k, v in r.items() if not k.startswith('_')})
        if not rows: print('no frames', p); continue
        S = summarize(rows)
        if a.ref and a.ref in pals:
            ref = [(c['lab'], c['w']) for c in pals[a.ref]['palette']]
            d = np.array([pal_dist(r['_pal'], ref) for r in rows]); S['pal_dist'] = dict(med=float(np.median(d)), p10=float(np.percentile(d, 10)), p90=float(np.percentile(d, 90)))
        S['_n_frames'] = len(rows)
        res[os.path.basename(p)] = S
        print(f'== {p}  ({len(rows)} frames)')
        for k, v in S.items():
            if k.startswith('_'): continue
            print(f'  {k:18s} med {v["med"]:8.3f}  p10 {v["p10"]:8.3f}  p90 {v["p90"]:8.3f}')
        print('  palette:', ' '.join(f'{c["hex"]}({c["w"]:.2f})' for c in S['_palette']))
    if a.json: json.dump(res, open(a.json, 'w'), indent=1)

if __name__ == '__main__':
    main()
