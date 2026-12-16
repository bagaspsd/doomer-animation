#!/usr/bin/env python3
"""Camera-motion metrics for any mp4 (JSON to stdout).  Needs numpy, scipy, opencv (cv2) and ffmpeg.
   /home/user/ws/r13/venv/bin/python cam_metrics.py clip.mp4 [--dump signals.npz] [--fps 30]
Pipeline: decode 270x480 gray @30 fps -> LK features + RANSAC similarity (tx,ty,log-scale,roll per frame, dominant layer A
and border-ring layer R) -> shot-boundary regions from colour-histogram change -> per-shot velocity profile classes,
fast-move events, high-frequency residual (handheld) in quiet windows, overshoot, vignette, sharpness.
Units: tx,ty in % of frame width per frame; scale in % per frame; roll deg per frame; speeds are 30 fps frames."""
import sys, json, argparse, subprocess
import numpy as np
import cv2
from scipy.signal import butter, sosfiltfilt
from scipy.ndimage import uniform_filter1d

H, W = 480, 270
MASK = np.full((H, W), 255, np.uint8); MASK[int(H * .62):int(H * .78), :] = 0   # subtitle band
R2 = (1 + (480 / 270) ** 2) / 12            # E|x|^2 of the frame in W^2 units (RMS image displacement)


def decode(path, w, h, gray, fps):
    vf = f'fps={fps},scale={w}:{h}:flags=area,' + ('format=gray' if gray else 'format=rgb24')
    r = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-vf', vf, '-f', 'rawvideo', '-'], capture_output=True)
    a = np.frombuffer(r.stdout, np.uint8)
    return a.reshape(-1, h, w) if gray else a.reshape(-1, h, w, 3)


def _decomp(M):
    a, b = M[0, 0], M[1, 0]
    t = M[:, 2] + M[:, :2] @ np.array([W / 2, H / 2]) - np.array([W / 2, H / 2])
    return t[0], t[1], np.log(np.hypot(a, b)), np.degrees(np.arctan2(b, a))


def _pair(p, c):
    out = np.full((2, 5), np.nan); nf = 0
    pts = cv2.goodFeaturesToTrack(p, 500, 0.005, 5, blockSize=5, mask=MASK)
    if pts is None or len(pts) < 12: return out, nf
    nx, st, _ = cv2.calcOpticalFlowPyrLK(p, c, pts, None, winSize=(25, 25), maxLevel=4)
    bk, st2, _ = cv2.calcOpticalFlowPyrLK(c, p, nx, None, winSize=(25, 25), maxLevel=4)
    ok = (st[:, 0] == 1) & (st2[:, 0] == 1) & (np.linalg.norm(bk - pts, axis=2)[:, 0] < 0.6)
    P, N = pts[ok, 0], nx[ok, 0]; nf = len(P)
    if nf < 10: return out, nf
    M, inl = cv2.estimateAffinePartial2D(P, N, method=cv2.RANSAC, ransacReprojThreshold=1.2, maxIters=500)
    if M is None: return out, nf
    out[0] = (*_decomp(M), int(inl.sum()))
    ring = (P[:, 0] < W * .22) | (P[:, 0] > W * .78) | (P[:, 1] < H * .18) | (P[:, 1] > H * .82)
    if ring.sum() >= 10:
        M3, i3 = cv2.estimateAffinePartial2D(P[ring], N[ring], method=cv2.RANSAC, ransacReprojThreshold=1.2, maxIters=500)
        if M3 is not None: out[1] = (*_decomp(M3), int(i3.sum()))
    return out, nf


def _pair_star(a): return _pair(*a)


def track(g):
    from multiprocessing import Pool
    pr = [(g[i - 1], g[i]) for i in range(1, len(g))]
    with Pool(4) as P: R = P.map(_pair_star, pr, chunksize=16)
    lay = np.stack([r[0] for r in R])            # (N-1, 2 layers [A,R], 5: tx,ty,logs,rot,ninl) in px of the 270-wide frame
    nfeat = np.array([r[1] for r in R])
    return lay, nfeat


def hist_d1(c):
    q = (c // 32).astype(np.int32); idx = q[..., 0] * 64 + q[..., 1] * 8 + q[..., 2]
    Hh = np.stack([np.bincount(f.ravel(), minlength=512) for f in idx]).astype(np.float32)
    Hh /= Hh.sum(1, keepdims=True)
    return np.r_[0, np.abs(Hh[1:] - Hh[:-1]).sum(1)]


def frame_stats(g):
    """vignette (corner/centre luminance) and sharpness (p95 gradient / contrast) per frame"""
    gf = g.astype(np.float32)
    ch, cw = H // 5, W // 5
    corners = np.mean([gf[:, :ch, :cw].mean((1, 2)), gf[:, :ch, -cw:].mean((1, 2)), gf[:, -ch:, :cw].mean((1, 2)), gf[:, -ch:, -cw:].mean((1, 2))], 0)
    centre = gf[:, H // 2 - ch:H // 2 + ch, W // 2 - cw:W // 2 + cw].mean((1, 2))
    vig = corners / np.maximum(centre, 1)
    sharp = np.zeros(len(g))
    for i in range(len(g)):
        gx = cv2.Sobel(gf[i], cv2.CV_32F, 1, 0, ksize=3); gy = cv2.Sobel(gf[i], cv2.CV_32F, 0, 1, ksize=3)
        G = np.hypot(gx, gy); G[int(H * .62):int(H * .78)] = 0
        sharp[i] = np.percentile(G, 97) / max(gf[i].std(), 1)
    return vig, sharp


def regions(d1, thr=0.25, gap=3):
    N = len(d1); hi = d1 >= thr; runs = []; i = 0
    while i < N:
        if hi[i]:
            j = i
            while j + 1 < N and hi[j + 1:j + 2 + gap].any(): j += 1
            runs.append((i, j)); i = j + 1
        else: i += 1
    return runs


def segments(d1, pad=2, minlen=9):
    N = len(d1); bad = np.zeros(N, bool)
    for a, b in regions(d1): bad[max(0, a - pad):b + pad + 1] = True
    segs = []; i = 0
    while i < N:
        if not bad[i]:
            j = i
            while j + 1 < N and not bad[j + 1]: j += 1
            if j - i + 1 >= minlen: segs.append((i, j))
            i = j + 1
        else: i += 1
    return segs


def vimg(L):
    tx = L[:, 0] / 270 * 100; ty = L[:, 1] / 270 * 100; z = L[:, 2] * 100; r = np.radians(L[:, 3]) * 100
    return np.sqrt(tx ** 2 + ty ** 2 + (z ** 2 + r ** 2) * R2)       # RMS image displacement, % of frame width per frame


def klass(vpk, tpk, v0, v1, cv):
    if vpk < 0.25: return 'still'
    if tpk < 0.25 and v1 < 0.45: return 'decay'
    if tpk > 0.75 and v0 < 0.45: return 'ramp'
    if v0 < 0.45 and v1 < 0.45: return 'bell'
    if cv < 0.35: return 'drift'
    return 'other'


def _bp(x, f0, f1, fps):
    sos = butter(2, [f0, min(f1, fps / 2 - 0.5)], btype='band', fs=fps, output='sos')
    pad = min(len(x) - 1, 30)
    y = np.concatenate([2 * x[0] - x[pad:0:-1], x, 2 * x[-1] - x[-2:-pad - 2:-1]])
    return sosfiltfilt(sos, y)[pad:-pad]


def _minwin(z, w):
    return min(np.sqrt(np.mean(z[s:s + w] ** 2)) for s in range(0, len(z) - w + 1, 2))


def metrics_from_signals(sig, i0=0, i1=None):
    """sig: dict(lay, d1, vig, sharp, fps).  Frames i0..i1 (frame indices).  Returns (flat metric dict, shot list, event list)."""
    fps = float(sig['fps']); lay = sig['lay']; d1 = sig['d1']
    i1 = len(d1) if i1 is None else i1
    lay = lay[i0:i1 - 1]; d1 = d1[i0:i1].copy(); d1[0] = 0   # lay[k] = motion frame k -> k+1 (local)
    # d1 local index k relates frame k-1 -> k, so segments() (frame index ranges) uses d1 directly
    dur = len(d1) / fps
    m = {}
    segs = segments(d1)
    m['cuts_per_min'] = len(regions(d1)) / dur * 60
    # ---- all valid frames
    V = []; Z = []; P = []; Rr = []
    shots = []
    for a, b in segs:
        L = lay[a:b, 0]
        if len(L) < 3 or np.isnan(L[:, 0]).any(): continue
        v = vimg(L); V.append(v)
        Z.append(np.abs(np.expm1(L[:, 2])) * 100); P.append(np.hypot(L[:, 0], L[:, 1]) / 270 * 100); Rr.append(np.abs(L[:, 3]))
        if len(L) >= 15:
            vs = uniform_filter1d(v, 3, mode='nearest'); n = len(vs); pk = int(np.argmax(vs)); vp = vs[pk]
            net = np.degrees(0) + L[:, 3].sum()
            shots.append(dict(t0=(i0 + a) / fps, dur=n / fps, vpk=float(vp), mean=float(v.mean()), tpk=pk / (n - 1),
                              v0=float(vs[:3].mean() / vp), v1=float(vs[-3:].mean() / vp), cv=float(vs.std() / max(vs.mean(), 1e-9)),
                              cls=klass(vp, pk / (n - 1), vs[:3].mean() / vp, vs[-3:].mean() / vp, vs.std() / max(vs.mean(), 1e-9)),
                              roll_net=float(net), zoom_net_pct=float(np.expm1(L[:, 2].sum()) * 100),
                              pan_net_w=float(np.hypot(L[:, 0].sum(), L[:, 1].sum()) / 270 * 100)))
            sh = shots[-1]; sh['pom'] = sh['vpk'] / max(sh['mean'], 1e-9); sh['roll_net_abs'] = abs(sh['roll_net'])
            sh['hh13'] = sh['hh38'] = sh['rh13'] = sh['os'] = float('nan')
            if len(L) >= 45:
                xy = [np.cumsum(L[:, k]) * 4 for k in (0, 1)]
                sh['hh13'] = float(np.mean([_minwin(_bp(x, 1, 3, fps)[4:-4], 20) for x in xy])); sh['hh38'] = float(np.mean([_minwin(_bp(x, 3, 8, fps)[4:-4], 15) for x in xy]))
                sh['rh13'] = float(_minwin(_bp(np.cumsum(L[:, 3]), 1, 3, fps)[4:-4], 20))
            if len(L) >= 24:
                C = np.stack([np.cumsum(L[:, 0]) / 270 * 100, np.cumsum(L[:, 1]) / 270 * 100, np.cumsum(L[:, 2]) * 60])
                x = C[int(np.argmax(np.abs(C[:, -1])))]; tot = x[-1]
                if abs(tot) >= 3: sh['os'] = float(max(0.0, ((x * np.sign(tot)).max() - abs(tot)) / abs(tot)))
    if not V: return m, shots, []
    V = np.concatenate(V); Z = np.concatenate(Z); P = np.concatenate(P); Rr = np.concatenate(Rr)
    for q in (50, 90, 99): m[f'vimg_p{q}'] = float(np.percentile(V, q))
    m['zoom_speed_p90'] = float(np.percentile(Z, 90)); m['pan_speed_p90'] = float(np.percentile(P, 90)); m['roll_speed_p90'] = float(np.percentile(Rr, 90))
    m['frac_still'] = float((V < 0.25).mean()); m['frac_fast'] = float((V > 3).mean())
    mv = [s for s in shots if s['cls'] != 'still']
    if mv:
        for c in ('decay', 'ramp', 'bell', 'drift'): m[f'cls_{c}'] = float(np.mean([s['cls'] == c for s in mv]))
        for k in ('tpk', 'v0', 'v1'): m[f'shot_{k}_med'] = float(np.median([s[k] for s in mv]))
        m['shot_peak_over_mean_med'] = float(np.median([s['vpk'] / max(s['mean'], 1e-9) for s in mv]))
        m['shot_vpk_med'] = float(np.median([s['vpk'] for s in mv]))
        m['roll_net_abs_med'] = float(np.median([abs(s['roll_net']) for s in mv]))
    # ---- fast events (camera travels > 3 % of the frame width per frame)
    ok = ~np.isnan(lay[:, 0, 0]); vall = vimg(np.nan_to_num(lay[:, 0])); fast = (vall > 2.0) & ok
    ev = []; i = 0
    while i < len(fast):
        if fast[i]:
            j = i
            while j + 1 < len(fast) and fast[j + 1:j + 4].any(): j += 1
            seg = vall[i:j + 1]
            if seg.max() > 3.5 and j - i + 1 >= 4:
                hi = np.where(seg > 0.5 * seg.max())[0]
                ev.append(dict(t=(i0 + i) / fps, n=j - i + 1, vpk=float(seg.max()), dur50=float((hi[-1] - hi[0] + 1) / fps),
                               dur_all=float((j - i + 1) / fps), tpk=float(np.argmax(seg) / max(len(seg) - 1, 1)),
                               zoom_net_pct=float(np.expm1(np.nansum(lay[i:j + 1, 0, 2])) * 100),
                               pan_net_w=float(np.hypot(np.nansum(lay[i:j + 1, 0, 0]), np.nansum(lay[i:j + 1, 0, 1])) / 270 * 100),
                               roll_net=float(np.nansum(lay[i:j + 1, 0, 3]))))
            i = j + 1
        else: i += 1
    m['fast_per_min'] = len(ev) / dur * 60
    if ev:
        m['fast_vpk_med'] = float(np.median([e['vpk'] for e in ev])); m['fast_dur50_med'] = float(np.median([e['dur50'] for e in ev]))
        m['fast_dur_all_med'] = float(np.median([e['dur_all'] for e in ev]))
    # ---- handheld: quietest window of the 1-3 and 3-8 Hz band-passed cumulative position (px at 1080), per shot >= 1.5 s
    h13 = []; h38 = []; r13 = []; r38 = []
    for a, b in segs:
        if b - a < 45: continue
        L = lay[a:b, 0]
        if np.isnan(L[:, 0]).any(): continue
        xy = [np.cumsum(L[:, k]) * 4 for k in (0, 1)]
        h13.append(np.mean([_minwin(_bp(x, 1, 3, fps)[4:-4], 20) for x in xy])); h38.append(np.mean([_minwin(_bp(x, 3, 8, fps)[4:-4], 15) for x in xy]))
        ro = np.cumsum(L[:, 3]); r13.append(_minwin(_bp(ro, 1, 3, fps)[4:-4], 20)); r38.append(_minwin(_bp(ro, 3, 8, fps)[4:-4], 15))
    if h13:
        m['hh_1_3Hz_px'] = float(np.median(h13)); m['hh_3_8Hz_px'] = float(np.median(h38))
        m['hh_roll_1_3Hz_deg'] = float(np.median(r13)); m['hh_roll_3_8Hz_deg'] = float(np.median(r38))
    # ---- overshoot: dominant-channel cumulative curve passes its final value and comes back by > 4 % of the move (shots >= 0.8 s)
    osv = []
    for a, b in segs:
        L = lay[a:b, 0]
        if len(L) < 24 or np.isnan(L[:, 0]).any(): continue
        C = np.stack([np.cumsum(L[:, 0]) / 270 * 100, np.cumsum(L[:, 1]) / 270 * 100, np.cumsum(L[:, 2]) * 100 * 0.6])
        k = int(np.argmax(np.abs(C[:, -1])));
        x = C[k]; tot = x[-1]
        if abs(tot) < 3: continue
        peak = (x * np.sign(tot)).max(); osv.append(max(0.0, (peak - abs(tot)) / abs(tot)))
    if osv: m['overshoot_frac_shots'] = float(np.mean(np.array(osv) > 0.04)); m['overshoot_med'] = float(np.median(osv))
    # ---- vignette & sharpness
    vig = sig['vig'][i0:i1]; sh = sig['sharp'][i0:i1]
    m['vig_mean'] = float(vig.mean()); m['vig_std'] = float(vig.std())
    m['sharp_med'] = float(np.median(sh)); m['sharp_cv'] = float(sh.std() / sh.mean())
    return m, shots, ev


def moves_from_signals(sig, i0=0, i1=None, minpk=0.3):
    """Individual moves (a speed bump of the dominant image speed): split every valid segment at its speed valleys.
       A move is censored at the start (cs) / end (ce) when it touches a shot boundary or the clip end.  Works for a single long shot."""
    from scipy.signal import find_peaks
    fps = float(sig['fps']); lay = sig['lay']; d1 = sig['d1']; i1 = len(d1) if i1 is None else i1
    lay = lay[i0:i1 - 1]; d1 = d1[i0:i1].copy(); d1[0] = 0
    out = []
    for a, b in segments(d1, minlen=8):
        L = lay[a:b, 0]
        if len(L) < 8 or np.isnan(L[:, 0]).any(): continue
        v = vimg(L); vs = uniform_filter1d(v, 3, mode='nearest'); n = len(vs)
        if vs.max() < minpk: continue
        pk, _ = find_peaks(vs, prominence=max(minpk, 0.3 * vs.max()), distance=4)
        if len(pk) == 0: pk = np.array([int(np.argmax(vs))])
        # edges between peaks at the valley, outer edges where speed falls under 8 % of the peak
        cuts = [int(p0 + np.argmin(vs[p0:p1 + 1])) for p0, p1 in zip(pk[:-1], pk[1:])]
        for q, p in enumerate(pk):
            lo = cuts[q - 1] if q > 0 else 0; hi = cuts[q] if q < len(cuts) else n - 1
            thr = max(0.08 * vs[p], 0.05)
            i = p
            while i > lo and vs[i - 1] > thr: i -= 1
            j = p
            while j < hi and vs[j + 1] > thr: j += 1
            if j - i + 1 < 6: continue
            seg = vs[i:j + 1]; vp = seg.max(); m = len(seg)
            r = dict(t0=(i0 + a + i) / fps, dur=m / fps, vpk=float(vp), mean=float(v[i:j + 1].mean()), pom=float(vp / max(v[i:j + 1].mean(), 1e-9)),
                     tpk=float((p - i) / max(m - 1, 1)), v0=float(seg[:3].mean() / vp), v1=float(seg[-3:].mean() / vp),
                     cs=bool(i == 0 and lo == 0), ce=bool(j == n - 1 and hi == n - 1),
                     roll_rate=float(np.median(np.abs(L[i:j + 1, 3]))), zoom_net_pct=float(np.expm1(L[i:j + 1, 2].sum()) * 100),
                     pan_net_w=float(np.hypot(L[i:j + 1, 0].sum(), L[i:j + 1, 1].sum()) / 270 * 100))
            r['cls'] = klass(vp, r['tpk'], r['v0'], r['v1'], float(seg.std() / max(seg.mean(), 1e-9)))
            # handheld in this move (>= 1.2 s): quiet-window 1-3 Hz of cumulative x,y (px at 1080)
            r['hh13'] = r['hh38'] = r['os'] = float('nan')
            if j - i + 1 >= 36:
                xy = [np.cumsum(L[i:j + 1, k]) * 4 for k in (0, 1)]
                r['hh13'] = float(np.mean([_minwin(_bp(x, 1, 3, fps)[4:-4], 18) for x in xy])); r['hh38'] = float(np.mean([_minwin(_bp(x, 3, 8, fps)[4:-4], 12) for x in xy]))
            C = np.stack([np.cumsum(L[i:j + 1, 0]) / 270 * 100, np.cumsum(L[i:j + 1, 1]) / 270 * 100, np.cumsum(L[i:j + 1, 2]) * 60])
            x = C[int(np.argmax(np.abs(C[:, -1])))]; tot = x[-1]
            if abs(tot) >= 3: r['os'] = float(max(0.0, ((x * np.sign(tot)).max() - abs(tot)) / abs(tot)))
            out.append(r)
    return out


def compute_signals(path, fps=30):
    g = decode(path, W, H, True, fps)
    c = decode(path, 135, 240, False, fps)
    lay, nfeat = track(g)
    d1 = hist_d1(c)
    vig, sharp = frame_stats(g)
    return dict(lay=lay, nfeat=nfeat, d1=d1, vig=vig, sharp=sharp, fps=np.array(float(fps)))


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('video'); ap.add_argument('--dump'); ap.add_argument('--fps', type=int, default=30)
    ap.add_argument('--signals', help='reuse a dumped .npz instead of decoding'); a = ap.parse_args()
    if a.signals: sig = dict(np.load(a.signals))
    else: sig = compute_signals(a.video, a.fps)
    if a.dump: np.savez_compressed(a.dump, **sig)
    m, shots, ev = metrics_from_signals(sig)
    mv = moves_from_signals(sig)
    print(json.dumps(dict(video=a.video, frames=int(len(sig['d1'])), fps=float(sig['fps']), metrics=m, shots=shots, fast_events=ev, moves=mv), indent=1))


if __name__ == '__main__':
    main()
