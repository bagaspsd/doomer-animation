#!/usr/bin/env python3
"""edit_metrics.py -- measure the EDITING of any vertical short (mp4): cuts/transitions, cut-to-word alignment,
caption styling/timing, loudness and bed-vs-voice level, SFX energy at transitions.

  python3 scripts/motion/edit_metrics.py VIDEO.mp4 [--words words.json] [--stems DIR] [--out report.json]
                                         [--strips DIR] [--name NAME] [--cap-y0 1150]

  VIDEO     any mp4 (any fps / size; analysed at 30 fps on a 135x240 grey copy so numbers are comparable across files)
  --words   [{"w":"He","s":0.0,"e":0.14}, ...]  (word onset/offset in s).  Whisper-style json (list) or {"words":[...]}.
            Needed for cut-to-word alignment, caption offsets, voice/bed split by word gaps.
  --stems   dir with vocals.wav + no_vocals.wav (demucs) -> exact voice vs bed loudness.  Optional.
  --gm-cache FILE   reuse/save the slow per-frame global-motion pass (npy)
  --sensitive       also count fast camera sweeps with a colour change as links (recall ~99 %, precision 0.67-0.74)
  Also reported: motion-compensated alpha curve + best easing per dissolve, edits/10 s by decile, edit-centre vs sentence/clause start,
  low-motion stretches > 3 s, discrete SFX (whoosh/hit) on the non-voice stem and their coincidence with edits.
  --strips  write one contact strip PNG (every frame around each transition) per transition to this dir.
Needs: numpy, opencv (cv2), PIL (strips only), ffmpeg/ffprobe on PATH.   Spec numbers: docs/motion/edit_spec.json.

Transition kinds (see docs/motion/EDITING.md):
  dissolve   alpha ramp A->B over >=3 frames that a linear blend explains better than either endpoint
  cut        1-4 frame event, one frame holds the change (residual of motion-compensated diff >=18 and >1.5x neighbours)
  whip       camera moves >25 px/frame (1080 px scale) for >=2 frames or sharpness drops below 0.4x of local median
  zoomwhip   |scale rate| >1.5 %/frame for >=2 frames
  whiplink   see below
  motion     high residual without a scene change (fast camera move / object pass): NOT a boundary
Boundary (an EDIT) = dissolve | cut | whiplink (a whip/zoomwhip >=5 frames with colour-histogram distance >0.5 across it = camera-move link).
Other whips/zoomwhips are in-world camera moves (reported, counted as `beats` when they also change
the scene: colour histogram Bhattacharyya >0.35 or grey diff >25 over +-4 f).
"""
import argparse, json, os, subprocess, sys
import numpy as np
import cv2

W, H = 135, 240
FPS = 30.0


# ----------------------------------------------------------------------------- decode
def probe(p):
    r = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'stream=codec_type,width,height,r_frame_rate,duration',
                        '-of', 'json', p], capture_output=True, text=True)
    j = json.loads(r.stdout)
    v = [s for s in j['streams'] if s['codec_type'] == 'video'][0]
    num, den = v['r_frame_rate'].split('/')
    has_a = any(s['codec_type'] == 'audio' for s in j['streams'])
    return dict(w=int(v['width']), h=int(v['height']), fps=float(num) / float(den), dur=float(v.get('duration') or 0), audio=has_a)


def decode(p, w, h, pix):
    r = subprocess.run(['ffmpeg', '-v', 'error', '-i', p, '-vf', f'fps={FPS},scale={w}:{h}:flags=area', '-pix_fmt', pix,
                        '-f', 'rawvideo', '-'], capture_output=True)
    a = np.frombuffer(r.stdout, np.uint8)
    return a.reshape(-1, h, w) if pix == 'gray' else a.reshape(-1, h, w, 3)


def caption_band(p, info, y0f=1150 / 1920, hf=400 / 1920):
    """crop the caption band (fractions of height) at half of 1080 wide -> (N, 200, 540, 3) at 30 fps"""
    y0 = int(info['h'] * y0f); hh = int(info['h'] * hf)
    r = subprocess.run(['ffmpeg', '-v', 'error', '-i', p, '-vf',
                        f'fps={FPS},scale=1080:-2,crop=1080:{int(1920*hf)}:0:{int(1920*y0f)},scale=540:{int(1920*hf)//2}:flags=area',
                        '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'], capture_output=True)
    return np.frombuffer(r.stdout, np.uint8).reshape(-1, int(1920 * hf) // 2, 540, 3)


# ----------------------------------------------------------------------------- global motion per frame
def global_motion(g):
    """per frame i (vs i-1): [res, mag, tx, ty, div, rot, fit, lapvar].  tx,ty = content motion in 1080-px/frame,
    div = scale rate * W (so zoom %/frame = div/W*100), res = mean |motion-compensated difference| (0..255)."""
    N = len(g); h, w = g.shape[1:]
    gx, gy = np.meshgrid(np.arange(w, dtype=np.float32), np.arange(h, dtype=np.float32))
    xs = (gx[::6, ::6] - w / 2) / w; ys = (gy[::6, ::6] - h / 2) / w
    M = np.stack([np.ones(xs.size), xs.ravel(), ys.ravel()], 1); P = np.linalg.pinv(M)
    out = np.zeros((N, 8), np.float32)
    for i in range(N):
        out[i, 7] = cv2.Laplacian(g[i], cv2.CV_32F).var()
        if i == 0:
            continue
        a, b = g[i - 1], g[i]
        fl = cv2.calcOpticalFlowFarneback(b, a, None, 0.5, 4, 15, 3, 5, 1.2, 0)
        wa = cv2.remap(a, gx + fl[..., 0], gy + fl[..., 1], cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
        res = np.abs(wa.astype(np.float32) - b).mean()
        u = fl[::6, ::6, 0].ravel(); v = fl[::6, ::6, 1].ravel(); pu = P @ u; pv = P @ v
        fit = np.sqrt(((M @ pu - u) ** 2 + (M @ pv - v) ** 2).mean())
        out[i, :7] = [res, np.hypot(fl[..., 0], fl[..., 1]).mean(), -pu[0] * 1080 / w, -pv[0] * 1080 / w,
                      -(pu[1] + pv[2]) / 2, -(pv[1] - pu[2]) / 2, fit * 1080 / w]
    return out


def events(res, thr=7.0, gap=2):
    ev = []
    for i in np.where(res > thr)[0]:
        if ev and i - ev[-1][-1] <= gap:
            ev[-1].append(int(i))
        else:
            ev.append([int(i)])
    return ev


def hsvhist(c):
    h = cv2.calcHist([cv2.cvtColor(c, cv2.COLOR_RGB2HSV)], [0, 1], None, [12, 6], [0, 180, 0, 256])
    return cv2.normalize(h, h, 1, 0, cv2.NORM_L1).ravel().astype(np.float32)


def _sm(f):
    f = cv2.GaussianBlur(f.astype(np.float32), (5, 5), 0)
    m = np.hypot(cv2.Sobel(f, cv2.CV_32F, 1, 0), cv2.Sobel(f, cv2.CV_32F, 0, 1))
    return m - m.mean()


def struct_corr(a, b):
    """normalised correlation of blurred gradient-magnitude maps: ~1 same picture (flash/bloom), <0.5 different picture"""
    x, y = _sm(a), _sm(b)
    return float((x * y).sum() / np.sqrt((x * x).sum() * (y * y).sum() + 1e-6))


def _runs(mask, minlen, gap=0):
    out = []; i = 0; n = len(mask)
    while i < n:
        if mask[i]:
            j = i
            while j < n and (mask[j] or (gap and j + 1 < n and mask[j + 1])):
                j += 1
            if j - i >= minlen:
                out.append(list(range(i, j)))
            i = j
        else:
            i += 1
    return out


SHAPES = {
    'linear': lambda t: t,
    'smoothstep': lambda t: t * t * (3 - 2 * t),
    'sine': lambda t: 0.5 - 0.5 * np.cos(np.pi * t),
    'ease_in_cubic': lambda t: t ** 3,
    'ease_out_cubic': lambda t: 1 - (1 - t) ** 3,
}


def _warp(img, tx, ty, zoom):
    h, w = img.shape
    M = np.array([[zoom, 0, (1 - zoom) * w / 2 + tx], [0, zoom, (1 - zoom) * h / 2 + ty]], np.float32)
    return cv2.warpAffine(img.astype(np.float32), M, (w, h), borderMode=cv2.BORDER_REPLICATE)


def dissolve_alpha_mc(g, gm, s, L):
    """Motion-compensated alpha curve of a dissolve starting at frame s (first blended frame) lasting L frames.
    Layer A = frame s-1 advanced along ITS camera velocity (mean of the 6 frames before), layer B = frame s+L advanced backwards along ITS velocity
    (mean of the 6 frames after); per frame alpha = LS fit of F_i = (1-a) A_i + a B_i.  Returns (alphas, rmse_ratio) where rmse_ratio = residual / best-endpoint error."""
    N = len(g); a0 = s - 1; b0 = min(N - 1, s + L)
    if a0 < 7 or b0 > N - 8:
        return None, None
    k = W / 1080.0
    def vel(r):
        return gm[r, 2].mean() * k, gm[r, 3].mean() * k, gm[r, 4].mean() / W
    va = vel(slice(a0 - 5, a0 + 1)); vb = vel(slice(b0 + 1, b0 + 7))
    al, rs = [], []
    for i in range(a0 + 1, b0):
        da = i - a0; db = i - b0
        A = _warp(g[a0], va[0] * da, va[1] * da, (1 + va[2]) ** da)
        B = _warp(g[b0], vb[0] * db, vb[1] * db, (1 + vb[2]) ** db)
        F = g[i].astype(np.float32); d = B - A; den = float((d * d).sum()) + 1e-6
        a = float(np.clip(((F - A) * d).sum() / den, -0.2, 1.2)); al.append(a)
        rs.append(float(np.abs(F - ((1 - a) * A + a * B)).mean() / max(1e-3, min(np.abs(F - A).mean(), np.abs(F - B).mean()))))
    return np.array(al), float(np.median(rs))


def fit_shape(al):
    """best (shape, start_frac, len_frac) for alpha samples at integer frames 1..n (n = len(al)); returns dict with sse per shape"""
    n = len(al); x = np.arange(1, n + 1, dtype=float); best = {}
    for name, f in SHAPES.items():
        b = (1e9, 0, 0)
        for s0 in np.arange(0.0, 3.01, 0.25):
            for ln in np.arange(max(2.0, n - 3), n + 4.01, 0.25):
                t = np.clip((x - s0) / ln, 0, 1); e = float(((f(t) - al) ** 2).sum())
                if e < b[0]: b = (e, s0, ln)
        best[name] = dict(rmse=round(float(np.sqrt(b[0] / n)), 3), start=b[1], len=b[2])
    return best



def classify(g, c, gm, thr=7.0, sensitive=False):
    res = gm[:, 0]; N = len(res); out = []
    lapm = np.convolve(gm[:, 7], np.ones(31) / 31, 'same')
    zr = gm[:, 4] / W * 100; sp = np.hypot(gm[:, 2], gm[:, 3])
    ev1 = events(res, thr)
    lmed = np.array([np.median(gm[max(0, i - 30):i + 31, 7]) for i in range(N)])
    # pass 3: sharpness-dip runs in near-static camera (slow dissolves / dissolves in dark low-contrast scenes)
    dip = (gm[:, 7] < 0.78 * np.maximum(lmed, 1)) & (sp < 10)
    ev3 = [e for e in _runs(dip, 4, 1) if not any(e[0] <= f[-1] + 2 and f[0] <= e[-1] + 2 for f in ev1)]
    # pass 4: fast camera moves (>45 px/frame for >=3 frames) = candidate links
    ev4 = [] if not sensitive else [e for e in _runs(sp > 45, 3, 1) if not any(e[0] <= f[-1] + 2 and f[0] <= e[-1] + 2 for f in ev1)]
    # second pass: long, low-amplitude dissolves (dark / low-contrast scenes): residual 4.2..7 for >=6 frames, not overlapping pass 1
    ev2 = [e for e in events(res, 4.2, 1) if len(e) >= 6 and not any(e[0] <= f[-1] + 2 and f[0] <= e[-1] + 2 for f in ev1)]
    allev = [(x, 0) for x in ev1] + [(x, 1) for x in ev2] + [(x, 2) for x in ev3] + [(x, 3) for x in ev4]
    # drop weak candidates that overlap an earlier weak candidate
    allev.sort(key=lambda z: (z[1] > 0, z[0][0])); keep = []
    for e_, w_ in allev:
        if w_ and any(e_[0] <= k[0][-1] + 2 and k[0][0] <= e_[-1] + 2 for k in keep):
            continue
        keep.append((e_, w_))
    for e, weak in sorted(keep, key=lambda z: z[0][0]):
        e0, e1 = e[0], e[-1]
        if e0 < 2 or e1 > N - 4:
            continue
        a = max(0, e0 - 2); b = min(N - 1, e1 + 1)
        A = g[a].astype(np.float32); B = g[b].astype(np.float32); y = A - B; yy = (y * y).sum() + 1e-6
        al, bl, dA, dB = [], [], [], []
        for i in range(a + 1, b):
            x = g[i].astype(np.float32) - B
            al.append(float((x * y).sum() / yy)); bl.append(float(np.abs(x - al[-1] * y).mean()))
            dA.append(float(np.abs(g[i].astype(np.float32) - A).mean())); dB.append(float(np.abs(x).mean()))
        al = np.array(al); bl = np.array(bl); best = np.minimum(dA, dB)
        mid = int(((al > 0.12) & (al < 0.88)).sum())
        isdis = mid >= 2 and int((bl < 0.75 * best).sum()) >= 2
        hd = float(cv2.compareHist(hsvhist(c[max(0, e0 - 4)]), hsvhist(c[min(N - 1, e1 + 4)]), cv2.HISTCMP_BHATTACHARYYA))
        sd = float(np.abs(g[max(0, e0 - 4)].astype(np.float32) - g[min(N - 1, e1 + 4)]).mean())
        pk = res[e0:e1 + 1]; L = e1 - e0 + 1; pi = int(np.argmax(pk))
        if weak in (1, 2) and not isdis:
            continue
        if isdis and struct_corr(g[max(0, e0 - 4)], g[min(N - 1, e1 + 4)]) > 0.5:
            isdis = False      # same picture before and after: a flash / bloom / exposure change, not an edit
            if weak:
                continue
        if weak == 3:
            if hd <= 0.4:
                continue
            out.append(dict(frame=int(e0), t=round(e0 / FPS, 3), len_frames=len(e), len_ms=round(len(e) / FPS * 1000), kind='whiplink', boundary=True,
                            scene_change=True, beat=True, peak_res=round(float(res[e0:e1 + 1].max()), 1), max_speed_px=round(float(sp[e0:e1 + 1].max()), 1),
                            zoom_pct_f=round(float(zr[e0:e1 + 1][np.abs(zr[e0:e1 + 1]).argmax()]), 2), sharp_min=round(float(gm[e0:e1 + 1, 7].min() / max(lapm[e0], 1)), 2),
                            hist=round(hd, 2), alpha=None, dir_before=[0, 0], dir_after=[0, 0]))
            continue
        if isdis:
            idx = np.where((al < 0.96) & (al > 0.04))[0]; kind = 'dissolve'; s = a + 1 + int(idx[0]); ln = len(idx) + 1
            if ln > 16:    # motion/confetti merged into the event: keep the sharpness-dip run around the deepest dip
                lo_ = max(0, s - 2); hi_ = min(N, s + ln + 2); k0 = lo_ + int(np.argmin(gm[lo_:hi_, 7])); r0 = k0; r1 = k0
                while r0 > 0 and gm[r0 - 1, 7] < 0.88 * max(lmed[r0 - 1], 1): r0 -= 1
                while r1 < N - 1 and gm[r1 + 1, 7] < 0.88 * max(lmed[r1 + 1], 1): r1 += 1
                if 4 <= r1 - r0 + 1 <= 30: s = r0; ln = r1 - r0 + 2
            prof = [round(float(v), 2) for v in al[idx[0]:idx[-1] + 1]]
        else:
            nb = max(res[e0 + pi - 1], res[min(N - 1, e0 + pi + 1)]); prof = None
            if pk.max() >= 18 and pk.max() > 1.5 * nb and L <= 6 and hd > 0.3:
                kind = 'cut'
            elif int((sp[e0:e1 + 1] > 25).sum()) >= 2 or gm[e0:e1 + 1, 7].min() < 0.4 * max(lapm[e0], 1):
                kind = 'whip'
            elif int((np.abs(zr[e0:e1 + 1]) > 1.5).sum()) >= 2:
                kind = 'zoomwhip'
            else:
                kind = 'motion'
            s = e0 + (pi if kind == 'cut' else 0); ln = 1 if kind == 'cut' else L
        sc = bool(hd > 0.35 or sd > 25)
        if kind in ('whip', 'zoomwhip') and L >= 5 and (hd > 0.5 or (sensitive and sp[e0:e1 + 1].max() >= 45 and hd > 0.38)):
            kind = 'whiplink'   # fast camera move that lands in a different scene (tilt/pan/push-through used as the edit)
        boundary = kind in ('dissolve', 'cut', 'whiplink')          # an EDIT: picture discontinuity or camera-move link
        beat = boundary or (kind in ('whip', 'zoomwhip') and sc)   # a visual change beat (edit or scene-changing fast camera move)
        j = slice(e0, e1 + 1)
        out.append(dict(frame=int(s), t=round(s / FPS, 3), len_frames=int(ln), len_ms=round(ln / FPS * 1000), kind=kind, boundary=boundary,
                        scene_change=sc, beat=beat, peak_res=round(float(pk.max()), 1), max_speed_px=round(float(sp[j].max()), 1),
                        zoom_pct_f=round(float(zr[j][np.abs(zr[j]).argmax()]), 2), sharp_min=round(float(gm[j, 7].min() / max(lapm[e0], 1)), 2),
                        hist=round(hd, 2), alpha=prof,
                        dir_before=[round(float(gm[max(0, e0 - 8):max(1, e0 - 1), 2].mean()), 1), round(float(gm[max(0, e0 - 8):max(1, e0 - 1), 3].mean()), 1)],
                        dir_after=[round(float(gm[e1 + 2:e1 + 9, 2].mean()), 1), round(float(gm[e1 + 2:e1 + 9, 3].mean()), 1)]))
    # pass 5 (soft dissolves): sharpness-dip run (<0.80 of local median, >=5 frames, slow camera) between two different pictures
    # (structure correlation <0.35 and colour-histogram distance >0.30) that no other boundary already explains
    dip5 = (gm[:, 7] < 0.85 * np.maximum(lmed, 1)) & (sp < 15)
    for e in [r for r in _runs(dip5, 4, 1) if r[0] >= 6 and r[-1] < N - 6 and len(r) <= 16]:   # longer dips are focus pulls / depth-of-field moves
        a_, b_ = max(0, e[0] - 3), min(N - 1, e[-1] + 3)
        if any(abs(o['frame'] - e[0]) <= 12 or (o['frame'] <= e[0] <= o['frame'] + o['len_frames'] and o['boundary']) for o in out if o['boundary']):
            continue
        if struct_corr(g[a_], g[b_]) > 0.35:
            continue
        hd5 = float(cv2.compareHist(hsvhist(c[a_]), hsvhist(c[b_]), cv2.HISTCMP_BHATTACHARYYA))
        if hd5 < 0.30:
            continue
        out.append(dict(frame=int(e[0]), t=round(e[0] / FPS, 3), len_frames=len(e), len_ms=round(len(e) / FPS * 1000), kind='dissolve', boundary=True, soft=True,
                        scene_change=True, beat=True, peak_res=round(float(res[e[0]:e[-1] + 1].max()), 1), max_speed_px=round(float(sp[e[0]:e[-1] + 1].max()), 1),
                        zoom_pct_f=0.0, sharp_min=round(float(gm[e[0]:e[-1] + 1, 7].min() / max(lapm[e[0]], 1)), 2), hist=round(hd5, 2), alpha=None,
                        dir_before=[0, 0], dir_after=[0, 0]))
    out.sort(key=lambda o: o['frame'])
    return out


# ----------------------------------------------------------------------------- words
def load_words(p):
    j = json.load(open(p))
    if isinstance(j, dict):
        j = j.get('words') or [w for s in j.get('segments', []) for w in s.get('words', [])]
    return [dict(w=str(w.get('w', w.get('word', ''))).strip(), s=float(w.get('s', w.get('start'))), e=float(w.get('e', w.get('end')))) for w in j]


def align(times, words, dur, rng=np.random.default_rng(1)):
    ws = np.array([w['s'] for w in words]); we = np.array([w['e'] for w in words])
    def stats(ts):
        off = np.array([t - ws[np.abs(ws - t).argmin()] for t in ts])
        k = np.array([np.abs(ws - t).argmin() for t in ts])
        inside = np.array([(t > ws[i] + 0.04) and (t < we[i] - 0.04) for t, i in zip(ts, k)])
        return off, inside
    off, ins = stats(times)
    rnd = rng.uniform(0.3, dur - 0.3, 2000); roff, rins = stats(rnd)
    f = lambda o, d: float((np.abs(o) <= d).mean())
    return dict(n=len(times), median_off_ms=round(float(np.median(off)) * 1000), mean_abs_off_ms=round(float(np.abs(off).mean()) * 1000),
                within_40ms=round(f(off, .04), 2), within_80ms=round(f(off, .08), 2), within_120ms=round(f(off, .12), 2),
                inside_word_pct=round(float(ins.mean()), 2),
                random_within_40ms=round(f(roff, .04), 2), random_within_80ms=round(f(roff, .08), 2), random_within_120ms=round(f(roff, .12), 2),
                random_inside_word_pct=round(float(rins.mean()), 2), offsets_ms=[round(float(o) * 1000) for o in off])


# ----------------------------------------------------------------------------- captions
def cap_track(a):
    """per frame white-with-dark-outline text bbox in the caption band (static in 3 consecutive frames). a: (N,200,540,3)"""
    k5 = np.ones((5, 5), np.uint8)
    def tm(f):
        Wm = (f.min(2) > 225).astype(np.uint8); D = (f.max(2) < 60).astype(np.uint8)
        return (Wm & cv2.dilate(D, k5))[78:128]
    Ts = [tm(f) for f in a]; out = []
    for i in range(len(a)):
        R = Ts[i] & Ts[max(0, i - 1)] & Ts[min(len(a) - 1, i + 1)]
        R = cv2.morphologyEx(R, cv2.MORPH_CLOSE, np.ones((5, 9), np.uint8))
        n, lab, st, cen = cv2.connectedComponentsWithStats(R)
        keep = [k for k in range(1, n) if st[k, 4] >= 25 and st[k, 3] >= 10]
        if not keep:
            out.append((0, 0, 0, 0, 0)); continue
        out.append((min(st[k, 0] for k in keep), max(st[k, 0] + st[k, 2] for k in keep),
                    min(st[k, 1] for k in keep) + 78, max(st[k, 1] + st[k, 3] for k in keep) + 78, sum(st[k, 4] for k in keep)))
    return np.array(out)


def cap_segments(t, minhold=4):
    N = len(t); segs = []; s0 = 0
    for i in range(1, N):
        a, b = t[i - 1], t[i]
        if abs(a[0] - b[0]) > 5 or abs(a[1] - b[1]) > 5 or (a[4] > 0) != (b[4] > 0):
            segs.append((s0, i - 1)); s0 = i
    segs.append((s0, N - 1))
    segs = [s for s in segs if s[1] - s[0] + 1 >= minhold and t[s[0]][4] > 0]
    m = []
    for s in segs:
        if m and abs(t[m[-1][0]][0] - t[s[0]][0]) <= 6 and abs(t[m[-1][0]][1] - t[s[0]][1]) <= 6 and s[0] - m[-1][1] <= 3:
            m[-1] = (m[-1][0], s[1])
        else:
            m.append(s)
    return m


def caption_report(p, info, words):
    a = caption_band(p, info); t = cap_track(a); segs = cap_segments(t)
    if not segs:
        return dict(n=0)
    cov = float(np.mean([t[i][4] > 0 for i in range(len(t))]))
    width = [(t[s[0] + 2][1] - t[s[0] + 2][0]) * 2 for s in segs]           # 1080-px scale
    ch = [(t[s[0] + 2][3] - t[s[0] + 2][2]) * 2 for s in segs]
    cy = [(t[s[0] + 2][2] + t[s[0] + 2][3]) / 2 * 2 + int(1920 * 1150 / 1920) for s in segs]
    cx = [(t[s[0] + 2][0] + t[s[0] + 2][1]) / 2 * 2 for s in segs]
    # pop: bbox width over frames 0..5 after onset relative to the settled width (frame >=3 in): pops show growth/shrink
    pops = []
    for s in segs:
        if s[1] - s[0] >= 8:
            w = np.array([t[s[0] + k][1] - t[s[0] + k][0] for k in range(0, 8)], float)
            pops.append(float((w.max() - w.min()) / max(w[-1], 1)))
    rep = dict(n=len(segs), coverage=round(cov, 3), dur_s_median=round(float(np.median([(s[1] - s[0] + 1) / FPS for s in segs])), 2),
               dur_s_p10_p90=[round(float(x), 2) for x in np.percentile([(s[1] - s[0] + 1) / FPS for s in segs], [10, 90])],
               centre_x_median=round(float(np.median(cx))), centre_y_frac_median=round(float(np.median(cy)) / 1920, 3),
               text_h_px_median=round(float(np.median(ch))), width_px_p10_median_p90=[round(float(x)) for x in np.percentile(width, [10, 50, 90])],
               pop_width_change_median=round(float(np.median(pops)), 3) if pops else None,
               onsets_s=[round(s[0] / FPS, 3) for s in segs])
    if words:
        ws = np.array([w['s'] for w in words]); on = np.array([s[0] / FPS for s in segs])
        off = np.array([x - ws[np.abs(ws - x).argmin()] for x in on])
        rep['onset_minus_word_onset_ms'] = dict(median=round(float(np.median(off)) * 1000), p10=round(float(np.percentile(off, 10)) * 1000),
                                                p90=round(float(np.percentile(off, 90)) * 1000))
        per = []
        for s in segs:
            t0, t1 = s[0] / FPS - .08, (s[1] + 1) / FPS - .08
            per.append(sum(1 for w in words if t0 <= w['s'] < t1))
        rep['words_per_caption_mean'] = round(float(np.mean(per)), 2)
        rep['words_per_caption_hist'] = {str(k): int(v) for k, v in zip(*np.unique(per, return_counts=True))}
    return rep


# ----------------------------------------------------------------------------- audio
def ffmpeg_audio(p, sr=44100):
    r = subprocess.run(['ffmpeg', '-v', 'error', '-i', p, '-vn', '-ac', '2', '-ar', str(sr), '-f', 'f32le', '-'], capture_output=True)
    return np.frombuffer(r.stdout, np.float32).reshape(-1, 2).T


def lufs(x, sr):
    """integrated BS.1770-ish loudness of (2,n) (K-weighting via ffmpeg-free biquads, gated)"""
    from scipy.signal import lfilter
    b1 = [1.53512485958697, -2.69169618940638, 1.19839281085285]; a1 = [1.0, -1.69065929318241, 0.73248077421585]
    b2 = [1.0, -2.0, 1.0]; a2 = [1.0, -1.99004745483398, 0.99007225036621]
    if sr != 48000:
        pass  # coefficients are for 48k; at 44.1k the error is < 0.3 LU, accepted for relative comparisons
    y = lfilter(b2, a2, lfilter(b1, a1, x, axis=1), axis=1)
    n = int(0.4 * sr); h = int(0.1 * sr)
    z = [np.mean(y[:, i:i + n] ** 2, axis=1).sum() for i in range(0, y.shape[1] - n, h)]
    z = np.array(z); l = -0.691 + 10 * np.log10(np.maximum(z, 1e-12))
    g = z[l > -70]
    if len(g) == 0:
        return -70.0
    g2 = z[(-0.691 + 10 * np.log10(np.maximum(z, 1e-12))) > (-0.691 + 10 * np.log10(g.mean()) - 10)]
    return float(-0.691 + 10 * np.log10(g2.mean()))


def band_db(x, sr, lo, hi):
    m = x.mean(0); F = np.fft.rfft(m * np.hanning(len(m))); f = np.fft.rfftfreq(len(m), 1 / sr)
    k = (f >= lo) & (f < hi)
    return float(10 * np.log10(max((np.abs(F[k]) ** 2).sum() / len(m) ** 2, 1e-20)))


def sfx_events(b, sr=44100, hop=0.01, n_fft=2048):
    """Discrete sound effects in the NON-VOICE stem b (2,n).  Stationary bed removed per frequency bin with a +-1.5 s running median of the log
    spectrogram; event = broadband excess.  Returns list of dict(t, kind, excess_db, dur_s, low_db).
      whoosh: >=6 dB excess over >=60 % of the 1.5-10 kHz bins for >=0.18 s (rising noise)
      hit:    >=9 dB excess in 40-250 Hz AND >=6 dB in 1.5-10 kHz within 60 ms, shorter than 0.18 s (impact / thump)"""
    from scipy.ndimage import median_filter
    m = b.mean(0); h = int(hop * sr); nf = (len(m) - n_fft) // h
    win = np.hanning(n_fft); f = np.fft.rfftfreq(n_fft, 1 / sr)
    S = np.zeros((nf, len(f)), np.float32)
    for i in range(nf):
        S[i] = 20 * np.log10(np.abs(np.fft.rfft(m[i * h:i * h + n_fft] * win)) + 1e-7)
    med = median_filter(S, size=(301, 1), mode='nearest')
    X = S - med
    hi = (f >= 1500) & (f < 10000); lo = (f >= 40) & (f < 250)
    frac = (X[:, hi] > 6).mean(1); hx = np.clip(X[:, hi], 0, None).mean(1); lx = np.clip(X[:, lo], 0, None).mean(1)
    out = []
    on = frac > 0.6; i = 0
    while i < nf:
        if on[i]:
            j = i
            while j < nf and on[j]:
                j += 1
            d = (j - i) * hop
            if d >= 0.05:
                k = i + int(np.argmax(hx[i:j]))
                kind = 'whoosh' if d >= 0.18 else ('hit' if lx[i:j].max() > 9 else 'blip')
                out.append(dict(t=round(k * hop + n_fft / 2 / sr, 3), kind=kind, excess_db=round(float(hx[i:j].max()), 1), dur_s=round(d, 2), low_db=round(float(lx[i:j].max()), 1)))
            i = j
        else:
            i += 1
    return out



def audio_report(p, words, stems, bounds, dur):
    x = ffmpeg_audio(p); sr = 44100
    rep = dict(integrated_lufs=round(lufs(x, sr), 1), peak_dbfs=round(float(20 * np.log10(max(np.abs(x).max(), 1e-9))), 1),
               mid_side_db=round(float(10 * np.log10(max(np.mean(((x[0] - x[1]) / 2) ** 2), 1e-14) / max(np.mean(((x[0] + x[1]) / 2) ** 2), 1e-14))), 1))
    # short-term loudness series (3 s windows every 1 s)
    st = [lufs(x[:, int(t * sr):int((t + 3) * sr)], sr) for t in np.arange(0, max(dur - 3, 0.5), 1.0)]
    rep['short_term_lufs_series'] = [round(v, 1) for v in st]
    rep['short_term_lufs_range'] = round(max(st) - min(st), 1) if st else None
    rep['band_db_rel_total'] = {k: round(band_db(x, sr, lo, hi) - band_db(x, sr, 20, 20000), 1) for k, (lo, hi) in
                                {'20-120': (20, 120), '120-500': (120, 500), '500-2k': (500, 2000), '2k-5k': (2000, 5000), '5k-12k': (5000, 12000)}.items()}
    if stems and os.path.exists(os.path.join(stems, 'vocals.wav')) and os.path.exists(os.path.join(stems, 'no_vocals.wav')):
        v = ffmpeg_audio(os.path.join(stems, 'vocals.wav')); b = ffmpeg_audio(os.path.join(stems, 'no_vocals.wav'))
        lv, lb = lufs(v, sr), lufs(b, sr)
        rep['voice_lufs'] = round(lv, 1); rep['bed_lufs'] = round(lb, 1); rep['voice_minus_bed_lu'] = round(lv - lb, 1)
        rep['bed_source'] = 'demucs stems'
        bm = b.mean(0)
    else:
        bm = None
    if words and bm is None:
        # estimate from word gaps (>=0.15 s): rms in gaps vs rms inside words of the mix; crude (voice leaks into gaps' reverb)
        m = x.mean(0); gaps = []
        for a_, b_ in zip(words[:-1], words[1:]):
            if b_['s'] - a_['e'] >= 0.15:
                gaps.append(m[int((a_['e'] + .04) * sr):int((b_['s'] - .02) * sr)])
        if gaps:
            gm_ = np.concatenate(gaps); rep['gap_rms_dbfs'] = round(float(10 * np.log10(np.mean(gm_ ** 2) + 1e-14)), 1)
            ins = np.concatenate([m[int(w['s'] * sr):int(w['e'] * sr)] for w in words])
            rep['in_word_rms_dbfs'] = round(float(10 * np.log10(np.mean(ins ** 2) + 1e-14)), 1)
            rep['voice_minus_gap_db'] = round(rep['in_word_rms_dbfs'] - rep['gap_rms_dbfs'], 1)
            rep['bed_source'] = 'word gaps (n=%d)' % len(gaps)
    # SFX / whoosh energy at boundaries: 2-10 kHz envelope (5 ms hop) in [t-0.12,t+0.25] vs median +-2 s
    from scipy.signal import butter, sosfilt
    sos = butter(4, [2000, 10000], 'bandpass', fs=sr, output='sos'); hp = sosfilt(sos, (b if bm is not None else x).mean(0)); hop = int(0.01 * sr)
    env = np.array([np.mean(hp[i:i + hop * 3] ** 2) for i in range(0, len(hp) - hop * 3, hop)]); env = 10 * np.log10(env + 1e-14)
    sfx = []
    for t in bounds:
        i = int(t * 100); a_, b_ = max(0, i - 12), min(len(env), i + 25)
        if b_ - a_ < 10:
            continue
        base = np.median(env[max(0, i - 200):min(len(env), i + 200)])
        sfx.append(float(env[a_:b_].max() - base))
    if sfx:
        rep['hf_burst_db_at_boundaries'] = dict(median=round(float(np.median(sfx)), 1), p90=round(float(np.percentile(sfx, 90)), 1),
                                                frac_over_6db=round(float(np.mean(np.array(sfx) > 6)), 2))
        rr = np.random.default_rng(2).uniform(1, dur - 1, 300); rs = []
        for t in rr:
            i = int(t * 100); a_, b_ = max(0, i - 12), min(len(env), i + 25)
            if b_ - a_ >= 10:
                rs.append(float(env[a_:b_].max() - np.median(env[max(0, i - 200):min(len(env), i + 200)])))
        rep['hf_burst_db_random'] = dict(median=round(float(np.median(rs)), 1), frac_over_6db=round(float(np.mean(np.array(rs) > 6)), 2))
    if bm is not None:
        ev = sfx_events(b)
        rep['sfx_events'] = dict(n=len(ev), per_min=round(len(ev) / dur * 60, 1), whoosh=sum(1 for e in ev if e['kind'] == 'whoosh'), hit=sum(1 for e in ev if e['kind'] == 'hit'),
                                 blip=sum(1 for e in ev if e['kind'] == 'blip'), times=[e['t'] for e in ev if e['kind'] != 'blip'])
        sel = np.array([e['t'] for e in ev if e['kind'] in ('whoosh', 'hit')])
        if len(sel) and len(bounds):
            near = lambda t: bool(((sel >= t - 0.25) & (sel <= t + 0.40)).any())
            rr = np.random.default_rng(4).uniform(1, dur - 1, 1000)
            rep['sfx_at_edits'] = dict(edits_with_whoosh_or_hit=round(float(np.mean([near(t) for t in bounds])), 2),
                                       random_times=round(float(np.mean([near(t) for t in rr])), 2), window_s=[-0.25, 0.40],
                                       edits=int(len(bounds)))
    return rep


# ----------------------------------------------------------------------------- strips
def write_strips(p, trs, d):
    from PIL import Image, ImageDraw
    os.makedirs(d, exist_ok=True)
    full = decode(p, 90, 160, 'rgb24')
    for k, t in enumerate(trs):
        if not t['boundary']:
            continue
        f0 = max(0, t['frame'] - 3); n = min(14, t['len_frames'] + 8); idx = [min(len(full) - 1, f0 + j) for j in range(n)]
        im = Image.new('RGB', (90 * n, 160)); dr = ImageDraw.Draw(im)
        for j, i in enumerate(idx):
            im.paste(Image.fromarray(full[i]), (j * 90, 0)); dr.text((j * 90 + 2, 2), str(i), fill=(255, 255, 0))
        im.save(os.path.join(d, f"{k:03d}_{t['kind']}_{t['frame']}.png"))


# ----------------------------------------------------------------------------- main
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('video'); ap.add_argument('--words'); ap.add_argument('--stems'); ap.add_argument('--out'); ap.add_argument('--strips')
    ap.add_argument('--name'); ap.add_argument('--gm-cache', help='npy file to cache/reuse the per-frame global motion (slow step)'); ap.add_argument('--sensitive', action='store_true', help='also count fast camera moves with a colour change as links (recall ~100 %%, precision ~60 %% on the refs)'); ap.add_argument('--no-captions', action='store_true'); ap.add_argument('--no-audio', action='store_true')
    a = ap.parse_args()
    info = probe(a.video); dur = info['dur']
    g = decode(a.video, W, H, 'gray'); c = decode(a.video, 54, 96, 'rgb24'); N = len(g); dur = N / FPS
    words = load_words(a.words) if a.words else None
    if words:
        words = [w for w in words if w['s'] < dur]
    if a.gm_cache and os.path.exists(a.gm_cache):
        gm = np.load(a.gm_cache)
    else:
        gm = global_motion(g)
        if a.gm_cache:
            np.save(a.gm_cache, gm)
    trs = classify(g, c, gm, sensitive=a.sensitive)
    bnd = [t for t in trs if t['boundary']]
    bt = np.array([t['frame'] / FPS for t in bnd])
    rep = dict(name=a.name or os.path.basename(a.video), source=info, analysed_fps=FPS, duration_s=round(dur, 2), frames=N)
    kinds = {}
    for t in trs:
        kinds[t['kind']] = kinds.get(t['kind'], 0) + 1
    rep['event_counts'] = kinds
    rep['n_boundaries'] = len(bnd)
    beats = [t for t in trs if t['beat']]
    rep['n_beats'] = len(beats); rep['beats_per_10s'] = round(len(beats) / dur * 10, 2)
    rep['fast_moves'] = dict(n=sum(1 for t in trs if t['kind'] in ('whip', 'zoomwhip')), max_speed_px_f=round(max([t['max_speed_px'] for t in trs] + [0]), 0),
                             median_sharp_min=round(float(np.median([t['sharp_min'] for t in trs if t['kind'] in ('whip', 'zoomwhip')] or [1])), 2))
    rep['boundary_counts'] = {k: sum(1 for t in bnd if t['kind'] == k) for k in ('dissolve', 'cut', 'whiplink')}
    rep['edits_strict_per_10s'] = round(sum(1 for t in bnd if t['kind'] in ('dissolve', 'cut')) / dur * 10, 2)
    rep['cuts_per_10s_overall'] = round(len(bnd) / dur * 10, 2)
    rep['cuts_per_10s_by_window'] = [int(((bt >= s) & (bt < s + 10)).sum()) for s in np.arange(0, dur, 10)]
    edges = np.r_[0, bt, dur]; sl = np.diff(edges)
    rep['shot_len_s'] = dict(mean=round(float(sl.mean()), 2), median=round(float(np.median(sl)), 2), p10=round(float(np.percentile(sl, 10)), 2),
                             p90=round(float(np.percentile(sl, 90)), 2), min=round(float(sl.min()), 2), max=round(float(sl.max()), 2))
    dis = [t for t in bnd if t['kind'] == 'dissolve']
    if dis:
        L = np.array([t['len_frames'] for t in dis])
        rep['dissolve_len_frames'] = dict(median=float(np.median(L)), mean=round(float(L.mean()), 1), p10=float(np.percentile(L, 10)), p90=float(np.percentile(L, 90)),
                                          hist={str(k): int(v) for k, v in zip(*np.unique(L, return_counts=True))})
        rep['dissolve_len_ms_median'] = round(float(np.median(L)) / FPS * 1000)
        rep['dissolve_sharp_min_median'] = round(float(np.median([t['sharp_min'] for t in dis])), 2)
    # motion-compensated alpha curves (camera motion of both layers extrapolated, then per-frame blend fit) and the best easing shape
    shp = {}; rows = []
    for t in dis:
        if t['len_frames'] < 4:
            continue
        al, q = dissolve_alpha_mc(g, gm, t['frame'], t['len_frames'])
        if al is None:
            continue
        f = fit_shape(al); best = min(f, key=lambda k: f[k]['rmse']); shp[best] = shp.get(best, 0) + 1
        t['alpha_mc'] = [round(float(v), 2) for v in al]; t['alpha_shape'] = best; t['alpha_fit_rmse'] = {k: f[k]['rmse'] for k in f}
        rows.append(f['linear']['rmse'])
    rep['dissolve_alpha'] = dict(n=len(rows), best_shape_counts=shp, median_linear_rmse=round(float(np.median(rows)), 3) if rows else None)
    # edit-density curve over normalised time (deciles) and cuts/10 s
    rep['edits_per_10s_by_decile'] = [round(float(((bt >= d * dur / 10) & (bt < (d + 1) * dur / 10)).sum() / (dur / 100)), 1) for d in range(10)]
    rep['camera_speed_px_f_by_decile'] = [round(float(np.hypot(gm[int(d * N / 10):int((d + 1) * N / 10), 2], gm[int(d * N / 10):int((d + 1) * N / 10), 3]).mean()), 1) for d in range(10)]
    # low-motion stretches > 3 s (candidates for hidden edits: each must be eye-checked) and the edits found inside them
    lowm = (np.hypot(gm[:, 2], gm[:, 3]) < 2.5) & (gm[:, 0] < 6)
    rep['low_motion_stretches_gt3s'] = [dict(start_s=round(r[0] / FPS, 2), end_s=round(r[-1] / FPS, 2), edits_inside=[round(t['frame'] / FPS, 2) for t in bnd if r[0] <= t['frame'] <= r[-1]])
                                        for r in _runs(lowm, 90, 3)]
    # boundary vs camera direction continuity: angle between motion before and after the transition
    ang = []
    for t in bnd:
        b, a2 = np.array(t['dir_before']), np.array(t['dir_after'])
        if np.hypot(*b) > 2 and np.hypot(*a2) > 2:
            ang.append(float(np.degrees(np.arccos(np.clip(b @ a2 / (np.hypot(*b) * np.hypot(*a2)), -1, 1)))))
    rep['dir_continuity'] = dict(n_with_motion_both_sides=len(ang), frac_within_45deg=round(float(np.mean(np.array(ang) < 45)), 2) if ang else None,
                                 median_angle_deg=round(float(np.median(ang)), 0) if ang else None)
    rep['moving_frac'] = round(float((np.hypot(gm[:, 2], gm[:, 3]) > 1.5).mean()), 2)   # frames with >1.5 px/frame global motion
    rep['median_speed_px_f'] = round(float(np.median(np.hypot(gm[:, 2], gm[:, 3]))), 1)
    rep['transitions'] = trs
    if words:
        rep['word_alignment_boundary_start'] = align(bt, words, dur) if len(bt) else None
        mid = np.array([(t['frame'] + t['len_frames'] / 2) / FPS for t in bnd])
        rep['word_alignment_boundary_mid'] = align(mid, words, dur) if len(mid) else None
        # cuts-in-pause: boundary within a gap >= 0.15 s between words
        gaps = [(x['e'], y['s']) for x, y in zip(words[:-1], words[1:]) if y['s'] - x['e'] >= 0.15]
        rep['frac_boundaries_in_word_gap'] = round(float(np.mean([any(a_ <= t <= b_ for a_, b_ in gaps) for t in bt])), 2) if len(bt) else None
        rep['speech_wpm'] = round(len(words) / (words[-1]['e'] - words[0]['s']) * 60)
        ends = '.?!'
        sent = np.array([words[i + 1]['s'] for i in range(len(words) - 1) if words[i]['w'][-1:] in ends])
        clause = np.array([words[i + 1]['s'] for i in range(len(words) - 1) if words[i]['w'][-1:] in ends + ',;:'])
        mid = np.array([(t['frame'] + t['len_frames'] / 2) / FPS for t in bnd]); rr = np.random.default_rng(7).uniform(1, dur - 1, 3000)
        fr = lambda ts, ss, d: float(np.mean([np.abs(ss - t).min() <= d for t in ts])) if len(ss) and len(ts) else None
        rep['edit_centre_near_sentence_start_0.5s'] = dict(edits=fr(mid, sent, .5), random=fr(rr, sent, .5), clause_edits=fr(mid, clause, .5), clause_random=fr(rr, clause, .5), n_sentences=int(len(sent)))
    if not a.no_captions:
        rep['captions'] = caption_report(a.video, info, words)
    if 'captions' in rep and rep['captions'].get('n') and len(bt):
        co = np.array(rep['captions']['onsets_s'])
        off = np.array([t - co[np.abs(co - t).argmin()] for t in bt]); rr = np.random.default_rng(3).uniform(.3, dur - .3, 2000)
        roff = np.array([t - co[np.abs(co - t).argmin()] for t in rr])
        rep['boundary_vs_caption_onset'] = dict(median_ms=round(float(np.median(off)) * 1000), within_1f=round(float((np.abs(off) <= 1.5 / FPS).mean()), 2),
                                                within_3f=round(float((np.abs(off) <= 3.5 / FPS).mean()), 2), random_within_1f=round(float((np.abs(roff) <= 1.5 / FPS).mean()), 2),
                                                random_within_3f=round(float((np.abs(roff) <= 3.5 / FPS).mean()), 2), offsets_ms=[round(float(o) * 1000) for o in off])
    if info['audio'] and not a.no_audio:
        rep['audio'] = audio_report(a.video, words, a.stems, bt, dur)
    if a.strips:
        write_strips(a.video, trs, a.strips)
    s = json.dumps(rep, indent=1)
    if a.out:
        open(a.out, 'w').write(s)
    # console summary
    print(f"== {rep['name']}  {dur:.1f}s  {N} frames @30 (source {info['fps']:.0f} fps)")
    print(f"boundaries {len(bnd)} = {rep['boundary_counts']}  cuts/10s {rep['cuts_per_10s_overall']}  per-10s-window {rep['cuts_per_10s_by_window']}")
    print(f"shot length s {rep['shot_len_s']}")
    if dis:
        print(f"dissolve len frames {rep['dissolve_len_frames']}  ms median {rep['dissolve_len_ms_median']}  sharpness-dip {rep['dissolve_sharp_min_median']}")
    print(f"direction continuity {rep['dir_continuity']}  moving frames {rep['moving_frac']}  median speed px/f {rep['median_speed_px_f']}")
    if words:
        for k in ('word_alignment_boundary_start',):
            w = rep[k]
            if w:
                print({q: w[q] for q in w if q != 'offsets_ms'}); print('in word gap', rep['frac_boundaries_in_word_gap'], 'wpm', rep['speech_wpm'])
    if 'boundary_vs_caption_onset' in rep:
        print('boundary vs caption', {q: v for q, v in rep['boundary_vs_caption_onset'].items() if q != 'offsets_ms'})
    print('beats', rep['n_beats'], 'fast moves', rep['fast_moves'])
    if 'captions' in rep:
        print('captions', {q: v for q, v in rep['captions'].items() if q != 'onsets_s'})
    if 'audio' in rep:
        print('audio', {q: v for q, v in rep['audio'].items() if q != 'short_term_lufs_series'})
    return rep


if __name__ == '__main__':
    main()
