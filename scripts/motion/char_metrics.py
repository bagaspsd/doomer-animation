#!/usr/bin/env python3
"""char_metrics.py - measure how ONE character moves in a clip (reference Short or our own render).

It tracks the character's head (and optionally torso / feet region / eyes) frame by frame with real trackers
(CSRT correlation tracker, or Lucas-Kanade feature tracking) and derives the numbers used in docs/motion/CHARACTER_MOTION.md:

  * travel speed profile (in head-widths per second), ease shape (smoothstep / cubic / quint / linear) of start and stop,
    acceleration frames, braking frames, overshoot % and settle frames, spring fit (f Hz, zeta) of the stop
  * bob: vertical head oscillation relative to the torso (or high-passed), amplitude in head-widths, frequency (FFT + autocorrelation)
  * step cadence from the feet region (ink spread oscillation), stride length in head-widths per step (when travel is measurable)
  * lean: angle of the torso->head vector against vertical, vs speed (regression slope)
  * size change (squash / stretch ratio of the head box via LK similarity scale, optional)
  * pose-hold analysis: share of frames with no motion while moving (1s / 2s / 3s animation test)
  * blinks from an eye box (ink area dips) : count, duration in frames, interval

Needs: python3, numpy, scipy, opencv with trackers (opencv-contrib-python-headless) for --tracker csrt (default);
`--tracker lk` works with plain opencv-python-headless.   matplotlib is optional (plots).

Example (a 30 fps reference, boxes in full-resolution 1080x1920 pixels measured at --seed frame):
  python3 char_metrics.py ref.mp4 --start 150 --end 205 --seed 156 \
      --head 430,650,720,890 --torso 480,940,680,1180 --feet 440,1180,740,1560 --out out/walk
All times in the output are seconds; all lengths are in head-widths (Hw) unless the key says px.
"""
import argparse, json, math, os, sys
import numpy as np
import cv2

# ----------------------------------------------------------------------------------------------- video + tracking
def read_frames(path, f0, f1, scale=0.5):
    cap = cv2.VideoCapture(path)
    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    cap.set(cv2.CAP_PROP_POS_FRAMES, f0)
    out = []
    ok, f = cap.read()
    if not ok:  # some containers refuse seeking: decode sequentially
        cap = cv2.VideoCapture(path)
        for _ in range(f0):
            cap.grab()
        ok, f = cap.read()
    first = True
    for _ in range(f0, f1 + 1):
        if not first:
            ok, f = cap.read()
        first = False
        if not ok:
            break
        out.append(cv2.resize(f, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA) if scale != 1 else f)
    return out, fps


def _csrt(frames, box, seed):
    mk = getattr(cv2, 'TrackerCSRT_create', None)
    if mk is None:
        raise RuntimeError('opencv has no CSRT tracker (install opencv-contrib-python-headless) - or use --tracker lk')

    def run(idx):
        t = mk()
        x0, y0, x1, y1 = box
        t.init(frames[idx[0]], (int(x0), int(y0), int(x1 - x0), int(y1 - y0)))
        o = [[(x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0]]
        for i in idx[1:]:
            ok, b = t.update(frames[i])
            o.append([b[0] + b[2] / 2, b[1] + b[3] / 2, b[2], b[3]] if ok else o[-1])
        return np.array(o)
    n = len(frames)
    fw, bw = run(list(range(seed, n))), run(list(range(seed, -1, -1)))
    c = np.vstack([bw[::-1][:-1], fw])
    return dict(cx=c[:, 0], cy=c[:, 1], w=c[:, 2], h=c[:, 3], rot=np.zeros(len(c)))


_LK = dict(winSize=(15, 15), maxLevel=3, criteria=(cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 40, 0.003))


def _lk(frames, box, seed, sclamp=0.03):
    g = [cv2.cvtColor(f, cv2.COLOR_BGR2GRAY) for f in frames]

    def feats(gray, b):
        x0, y0, x1, y1 = [int(round(v)) for v in b]
        m = np.zeros_like(gray)
        m[max(y0, 0):max(y1, 0), max(x0, 0):max(x1, 0)] = 255
        p = cv2.goodFeaturesToTrack(gray, 60, 0.005, 3, mask=m, blockSize=5)
        return p if p is not None else np.zeros((0, 1, 2), np.float32)

    def run(idx):
        x0, y0, x1, y1 = box
        cx, cy, w, h, rot = (x0 + x1) / 2, (y0 + y1) / 2, float(x1 - x0), float(y1 - y0), 0.0
        o = [(cx, cy, w, h, rot)]
        pts = feats(g[idx[0]], box)
        for k in range(1, len(idx)):
            a, b = idx[k - 1], idx[k]
            if len(pts) < 8 or k % 10 == 0:
                pts = feats(g[a], (cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2))
            if len(pts) >= 4:
                p1, st, _ = cv2.calcOpticalFlowPyrLK(g[a], g[b], pts, None, **_LK)
                pb, sb, _ = cv2.calcOpticalFlowPyrLK(g[b], g[a], p1, None, **_LK)
                ok = (st.ravel() == 1) & (sb.ravel() == 1) & (np.linalg.norm(pb.reshape(-1, 2) - pts.reshape(-1, 2), axis=1) < 1.0)
                if ok.sum() >= 4:
                    M, _ = cv2.estimateAffinePartial2D(pts[ok].reshape(-1, 2), p1[ok].reshape(-1, 2), method=cv2.RANSAC, ransacReprojThreshold=1.0)
                    if M is not None:
                        s = min(1 + sclamp, max(1 - sclamp, math.sqrt(abs(np.linalg.det(M[:, :2])))))
                        nc = M @ np.array([cx, cy, 1.0])
                        cx, cy, w, h, rot = float(nc[0]), float(nc[1]), w * s, h * s, rot + math.atan2(M[1, 0], M[0, 0])
                        pts = p1[ok].reshape(-1, 1, 2)
            o.append((cx, cy, w, h, rot))
        return np.array(o)
    n = len(frames)
    fw, bw = run(list(range(seed, n))), run(list(range(seed, -1, -1)))
    bw = bw.copy()
    bw[:, 4] = -bw[:, 4]
    c = np.vstack([bw[::-1][:-1], fw])
    return dict(cx=c[:, 0], cy=c[:, 1], w=c[:, 2], h=c[:, 3], rot=c[:, 4])


def track(frames, box, seed, kind='csrt'):
    return _csrt(frames, box, seed) if kind == 'csrt' else _lk(frames, box, seed)


# ----------------------------------------------------------------------------------------------- series helpers
def savgol(x, win=5, order=2):
    from scipy.signal import savgol_filter
    win = min(win if win % 2 else win + 1, (len(x) // 2) * 2 - 1)
    return savgol_filter(x, win, min(order, win - 1)) if win >= 3 else np.asarray(x, float)


def highpass(x, fps, win_s=0.6):
    k = max(3, int(round(win_s * fps)) | 1)
    pad = np.pad(x, (k // 2, k // 2), mode='edge')
    ma = np.convolve(pad, np.ones(k) / k, mode='valid')
    return x - ma


def dominant_freq(x, fps, lo=0.7, hi=9.0):
    """dominant oscillation frequency (Hz) by zero-padded FFT, cross-checked with autocorrelation. returns (fft_hz, acf_hz, strength)"""
    x = np.asarray(x, float)
    x = x - x.mean()
    if len(x) < 8 or x.std() < 1e-9:
        return None, None, 0.0
    n = 4096
    F = np.abs(np.fft.rfft(x * np.hanning(len(x)), n))
    fr = np.fft.rfftfreq(n, 1 / fps)
    band = (fr >= lo) & (fr <= hi)
    i = np.argmax(F * band)
    fft_hz = float(fr[i])
    strength = float(F[i] / (F[band].sum() + 1e-9))
    ac = np.correlate(x, x, 'full')[len(x) - 1:]
    ac = ac / (ac[0] + 1e-12)
    lagmin, lagmax = int(fps / hi), min(len(x) - 2, int(fps / lo))
    acf_hz = None
    if lagmax > lagmin + 2:
        seg = ac[lagmin:lagmax + 1]
        j = int(np.argmax(seg))
        if 0 < j < len(seg) - 1 or True:
            acf_hz = float(fps / (lagmin + j))
    return fft_hz, acf_hz, strength


def spring_step(x, f, z):
    x = np.asarray(x, float)
    out = np.zeros_like(x)
    m = x > 0
    w = 2 * math.pi * f
    if z >= 1:
        out[m] = 1 - np.exp(-w * x[m]) * (1 + w * x[m])
    else:
        wd = w * math.sqrt(1 - z * z)
        out[m] = 1 - np.exp(-z * w * x[m]) * (np.cos(wd * x[m]) + (z * w / wd) * np.sin(wd * x[m]))
    return out


def fit_spring(t, y, t0_guess):
    """fit y(t) = a + b * spring_step(t - t0, f, z).  returns dict(f,z,t0,overshoot_pct,rms)"""
    from scipy.optimize import least_squares
    y = np.asarray(y, float)
    a0, b0 = y[0], y[-1] - y[0]
    best = None
    for f0 in (2.0, 4.0, 7.0):
        for z0 in (0.3, 0.6, 0.9):
            def res(p):
                a, b, t0, f, z = p
                return a + b * spring_step(t - t0, f, z) - y
            try:
                r = least_squares(res, [a0, b0, t0_guess, f0, z0], bounds=([-1e9, -1e9, t0_guess - 0.3, 0.5, 0.05], [1e9, 1e9, t0_guess + 0.3, 20, 1.5]))
            except Exception:
                continue
            if best is None or r.cost < best.cost:
                best = r
    if best is None:
        return None
    a, b, t0, f, z = best.x
    ov = math.exp(-math.pi * z / math.sqrt(1 - z * z)) * 100 if z < 1 else 0.0
    return dict(f_hz=float(f), zeta=float(z), t0=float(t0), overshoot_pct=float(ov), rms=float(math.sqrt(2 * best.cost / len(y))))


EASES = {
    'linear': lambda k: k,
    'smoothstep': lambda k: k * k * (3 - 2 * k),
    'smootherstep': lambda k: k ** 3 * (k * (6 * k - 15) + 10),
    'inOutCubic': lambda k: 4 * k ** 3 if k < .5 else 1 - (-2 * k + 2) ** 3 / 2,
    'outCubic': lambda k: 1 - (1 - k) ** 3,
    'inCubic': lambda k: k ** 3,
    'outQuint': lambda k: 1 - (1 - k) ** 5,
    'inOutSine': lambda k: 0.5 - 0.5 * math.cos(math.pi * k),
}


def ease_fit(t, y):
    """which easing curve best describes a monotone move y(t)? returns dict(best, rms{name})"""
    y = np.asarray(y, float)
    if abs(y[-1] - y[0]) < 1e-9:
        return None
    k = (y - y[0]) / (y[-1] - y[0])
    u = np.linspace(0, 1, len(y))
    r = {}
    for n, fn in EASES.items():
        r[n] = float(np.sqrt(np.mean((np.array([fn(v) for v in u]) - k) ** 2)))
    return dict(best=min(r, key=r.get), rms=r)


# ----------------------------------------------------------------------------------------------- metrics
def analyse(parts, fps, f0, args, frames=None):
    head = parts['head']
    n = len(head['cx'])
    t = (np.arange(n) + f0) / fps
    Hw = float(head['w'][min(args.seed - f0, n - 1)])      # head width in tracker px at the seed frame
    out = dict(fps=fps, frames=[f0, f0 + n - 1], head_width_px=Hw / args.scale, n=n)
    hx, hy = head['cx'] / Hw, head['cy'] / Hw
    torso = parts.get('torso')
    # --- speed profile (head, in Hw/s). if a torso exists use the torso (the head bobs; the torso carries the travel)
    base = torso if torso is not None else head
    bx, by = base['cx'] / Hw, base['cy'] / Hw
    dx = np.gradient(savgol(bx, 7)) * fps
    dy = np.gradient(savgol(by, 7)) * fps
    sp = np.hypot(dx, dy)
    out['speed_peak_Hw_s'] = float(sp.max())
    out['speed_mean_Hw_s'] = float(sp.mean())
    mv = sp > max(0.1 * sp.max(), 0.05)
    if mv.any():
        i0, i1 = int(np.argmax(mv)), int(len(mv) - np.argmax(mv[::-1]) - 1)
        ip = int(np.argmax(sp))
        out['move_start_frame'] = f0 + i0
        out['move_end_frame'] = f0 + i1
        out['accel_frames'] = int(ip - i0)
        out['brake_frames'] = int(i1 - ip)
        out['accel_time_s'] = float((ip - i0) / fps)
        out['brake_time_s'] = float((i1 - ip) / fps)
        if ip - i0 >= 4:
            out['accel_ease'] = ease_fit(t[i0:ip + 1], sp[i0:ip + 1])
        if i1 - ip >= 4:
            out['brake_ease'] = ease_fit(t[ip:i1 + 1], sp[ip:i1 + 1])
    # --- discrete moves: segments of the (head - torso) or head path whose speed exceeds 1.0 Hw/s (pose-to-pose transitions)
    if torso is not None:
        mx, my = (head['cx'] - torso['cx']) / Hw, (head['cy'] - torso['cy']) / Hw
    else:
        mx, my = hx, hy
    msp = np.hypot(np.gradient(savgol(mx, 5)), np.gradient(savgol(my, 5))) * fps
    out['still_share_below_0.25Hw_s'] = float((msp < 0.25).mean())
    moves, i = [], 0
    on = msp > 1.0
    while i < n:
        if on[i]:
            j = i
            while j + 1 < n and on[j + 1]:
                j += 1
            if j - i + 1 >= 2:
                # extend to where speed falls below 25% of this move's peak (the visible start / end of the move)
                pk = msp[i:j + 1].max()
                a, b = i, j
                while a > 0 and msp[a - 1] > 0.25 * pk:
                    a -= 1
                while b < n - 1 and msp[b + 1] > 0.25 * pk:
                    b += 1
                moves.append(dict(start=int(f0 + a), frames=int(b - a + 1), dur_s=float((b - a + 1) / fps), peak_Hw_s=float(pk),
                                  peak_frame_from_start=int(np.argmax(msp[a:b + 1])), dist_Hw=float(np.hypot(mx[b] - mx[a], my[b] - my[a]))))
            i = j + 1
        else:
            i += 1
    out['moves'] = moves
    # --- bob: head vertical motion relative to torso (camera cancels) or high-passed
    if torso is not None:
        rel = (head['cy'] - torso['cy']) / Hw
        relx = (head['cx'] - torso['cx']) / Hw
        bob = highpass(rel, fps)
        sway = highpass(relx, fps)
    else:
        bob = highpass(hy, fps)
        sway = highpass(hx, fps)
    out['bob_p2p_Hw'] = float(np.percentile(bob, 95) - np.percentile(bob, 5))
    out['bob_rms_Hw'] = float(np.sqrt(np.mean(bob ** 2)))
    out['sway_rms_Hw'] = float(np.sqrt(np.mean(sway ** 2)))
    fh, ah, st = dominant_freq(bob, fps)
    out['bob_hz_fft'], out['bob_hz_acf'], out['bob_peak_strength'] = fh, ah, st
    fh2, ah2, st2 = dominant_freq(sway, fps)
    out['sway_hz_fft'], out['sway_hz_acf'] = fh2, ah2
    # --- lean angle (torso -> head vector vs vertical, deg; + = head ahead along +x), and vs speed
    if torso is not None:
        vx, vy = head['cx'] - torso['cx'], torso['cy'] - head['cy']
        lean = np.degrees(np.arctan2(vx, vy))
        out['lean_deg_mean'] = float(lean.mean())
        out['lean_deg_range'] = [float(lean.min()), float(lean.max())]
        sdx = dx  # signed travel direction along x
        if np.ptp(sdx) > 1e-6 and n > 6:
            A = np.vstack([sdx, np.ones(n)]).T
            coef, res, *_ = np.linalg.lstsq(A, savgol(lean, 5), rcond=None)
            out['lean_vs_vx_deg_per_Hw_s'] = float(coef[0])
            out['lean_vs_vx_offset_deg'] = float(coef[1])
            out['lean_vs_vx_corr'] = float(np.corrcoef(sdx, savgol(lean, 5))[0, 1])
    # --- tilt (head rotation, LK only)
    if np.any(head['rot'] != 0):
        out['head_tilt_deg_range'] = [float(np.degrees(head['rot'].min())), float(np.degrees(head['rot'].max()))]
    # --- size (squash/stretch): head box h/w ratio and area change relative to the seed
    out['head_size_ratio_range'] = [float((head['w'] / Hw).min()), float((head['w'] / Hw).max())]
    # --- pose holds: fraction of frames whose head+torso displacement is ~0 (while the character is moving)
    d = np.hypot(np.diff(base['cx']), np.diff(base['cy'])) / args.scale  # full-res px / frame
    dh = np.hypot(np.diff(head['cx']), np.diff(head['cy'])) / args.scale
    moving = np.convolve((np.hypot(np.diff(bx), np.diff(by)) * Hw / args.scale) > 0.6, np.ones(3), 'same') > 0
    hold = dh < 0.5 / 1.0
    out['hold_frames_share_when_moving'] = float(hold[moving].mean()) if moving.any() else None
    out['hold_threshold_px_fullres'] = 0.5
    # --- feet / steps
    if 'feet' in parts and frames is not None:
        fe = parts['feet']
        spread, cy_ = [], []
        for i in range(n):
            x0, y0 = int(fe['cx'][i] - fe['w'][i] / 2), int(fe['cy'][i] - fe['h'][i] / 2)
            x1, y1 = int(fe['cx'][i] + fe['w'][i] / 2), int(fe['cy'][i] + fe['h'][i] / 2)
            g = cv2.cvtColor(frames[i][max(y0, 0):y1, max(x0, 0):x1], cv2.COLOR_BGR2GRAY)
            ys, xs = np.where(g < 70)
            if len(xs) < 10:
                spread.append(np.nan)
                cy_.append(np.nan)
                continue
            spread.append(xs.std() / Hw)
            cy_.append(ys.mean() / Hw)
        spread = np.array(spread)
        cy_ = np.array(cy_)
        for nm, s in (('feet_spread', spread), ('feet_cy', cy_)):
            ok = ~np.isnan(s)
            if ok.sum() > 8:
                s = np.interp(np.arange(n), np.arange(n)[ok], s[ok])
                fh, ah, st = dominant_freq(highpass(s, fps, 0.8), fps, 1.0, 12.0)
                out[nm + '_hz_fft'], out[nm + '_hz_acf'], out[nm + '_strength'] = fh, ah, st
        out['_feet_spread'] = spread.tolist()
    return out


def eyes_blinks(frames, eye_box_fullscale, head, seed, scale, fps, f0):
    """eye box is given at the seed frame (tracker px); it rides on the head track. ink = dark pixels inside the box."""
    ex0, ey0, ex1, ey1 = eye_box_fullscale
    s = seed - f0
    ox, oy = ex0 - head['cx'][s], ey0 - head['cy'][s]
    ew, eh = ex1 - ex0, ey1 - ey0
    area = []
    for i, f in enumerate(frames):
        x0, y0 = int(head['cx'][i] + ox), int(head['cy'][i] + oy)
        g = cv2.cvtColor(f[max(y0, 0):y0 + int(eh), max(x0, 0):x0 + int(ew)], cv2.COLOR_BGR2GRAY)
        area.append(float((g < 90).sum()))
    a = np.array(area)
    base = np.percentile(a, 80) if a.max() > 0 else 1
    closed = a < 0.45 * base
    ev, i = [], 0
    while i < len(closed):
        if closed[i]:
            j = i
            while j + 1 < len(closed) and closed[j + 1]:
                j += 1
            ev.append((i + f0, j - i + 1))
            i = j + 1
        else:
            i += 1
    return dict(ink_area=a.tolist(), blinks=[dict(frame=e[0], dur_frames=e[1], dur_s=e[1] / fps) for e in ev])


def overlay(frames, parts, f0, path, every=3, cols=8, w=170):
    colr = [(0, 0, 255), (0, 200, 0), (255, 0, 0), (0, 200, 255)]
    tiles = []
    for i in range(0, len(frames), every):
        im = frames[i].copy()
        for k, (nm, T) in enumerate(parts.items()):
            x, y, ww, hh = T['cx'][i], T['cy'][i], T['w'][i], T['h'][i]
            cv2.rectangle(im, (int(x - ww / 2), int(y - hh / 2)), (int(x + ww / 2), int(y + hh / 2)), colr[k % 4], 2)
        h = int(im.shape[0] * w / im.shape[1])
        im = cv2.resize(im, (w, h))
        cv2.putText(im, str(f0 + i), (3, 14), 0, 0.5, (0, 0, 0), 2)
        cv2.putText(im, str(f0 + i), (3, 14), 0, 0.5, (0, 255, 255), 1)
        tiles.append(im)
    while len(tiles) % cols:
        tiles.append(np.zeros_like(tiles[0]))
    cv2.imwrite(path, np.vstack([np.hstack(tiles[k:k + cols]) for k in range(0, len(tiles), cols)]), [cv2.IMWRITE_JPEG_QUALITY, 88])


def plot(parts, m, fps, f0, path):
    try:
        import matplotlib
        matplotlib.use('Agg')
        import matplotlib.pyplot as plt
    except Exception:
        return
    head = parts['head']
    n = len(head['cx'])
    t = (np.arange(n) + f0) / fps
    Hw = head['w'][0] if 'seed_w' not in m else m['seed_w']
    fig, ax = plt.subplots(3, 1, figsize=(10, 8), sharex=True)
    ax[0].plot(t, head['cx'] / Hw, label='head x (Hw)')
    ax[0].plot(t, head['cy'] / Hw, label='head y (Hw)')
    if 'torso' in parts:
        ax[0].plot(t, parts['torso']['cx'] / Hw, '--', label='torso x')
        ax[0].plot(t, parts['torso']['cy'] / Hw, '--', label='torso y')
    ax[0].legend()
    ax[0].grid()
    rel = (head['cy'] - (parts['torso']['cy'] if 'torso' in parts else 0)) / Hw
    ax[1].plot(t, highpass(rel, fps), '.-', label='bob (head dy, high-passed, Hw)')
    ax[1].legend()
    ax[1].grid()
    base = parts.get('torso', head)
    sp = np.hypot(np.gradient(savgol(base['cx'] / Hw, 7)), np.gradient(savgol(base['cy'] / Hw, 7))) * fps
    ax[2].plot(t, sp, label='speed Hw/s')
    ax[2].legend()
    ax[2].grid()
    ax[2].set_xlabel('s')
    plt.tight_layout()
    plt.savefig(path, dpi=80)
    plt.close()


def box(s):
    return tuple(float(v) for v in s.split(','))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('video')
    ap.add_argument('--start', type=int, required=True, help='first frame')
    ap.add_argument('--end', type=int, required=True, help='last frame')
    ap.add_argument('--seed', type=int, help='frame the boxes were measured on (default: start)')
    ap.add_argument('--head', type=box, required=True, help='x0,y0,x1,y1 in full-res px at the seed frame')
    ap.add_argument('--torso', type=box)
    ap.add_argument('--feet', type=box, help='legs/feet region (full-res) for step cadence')
    ap.add_argument('--eyes', type=box, help='eye region (full-res) for blink detection')
    ap.add_argument('--tracker', default='csrt', choices=['csrt', 'lk'])
    ap.add_argument('--scale', type=float, default=0.5, help='working scale (default 0.5)')
    ap.add_argument('--fps', type=float, help='override fps')
    ap.add_argument('--out', default='char_metrics_out')
    a = ap.parse_args()
    a.seed = a.seed if a.seed is not None else a.start
    frames, fps = read_frames(a.video, a.start, a.end, a.scale)
    fps = a.fps or fps
    sc = lambda b: tuple(v * a.scale for v in b)
    si = a.seed - a.start
    parts = {'head': track(frames, sc(a.head), si, a.tracker)}
    if a.torso:
        parts['torso'] = track(frames, sc(a.torso), si, a.tracker)
    if a.feet:
        # the feet box rides on the torso (or head) offset so it follows the body through the clip
        anchor = parts.get('torso', parts['head'])
        fb = sc(a.feet)
        ox, oy = (fb[0] + fb[2]) / 2 - anchor['cx'][si], (fb[1] + fb[3]) / 2 - anchor['cy'][si]
        n = len(frames)
        parts['feet'] = dict(cx=anchor['cx'] + ox, cy=anchor['cy'] + oy, w=np.full(n, fb[2] - fb[0]), h=np.full(n, fb[3] - fb[1]), rot=np.zeros(n))
    m = analyse(parts, fps, a.start, a, frames)
    m['seed_w'] = float(parts['head']['w'][si])
    if a.eyes:
        m['eyes'] = eyes_blinks(frames, sc(a.eyes), parts['head'], a.seed, a.scale, fps, a.start)
    os.makedirs(os.path.dirname(os.path.abspath(a.out)), exist_ok=True)
    tr = {k: {kk: (vv / a.scale if kk in ('cx', 'cy', 'w', 'h') else vv).tolist() for kk, vv in v.items()} for k, v in parts.items()}
    json.dump(dict(metrics=m, tracks_fullres_px=tr), open(a.out + '.json', 'w'), indent=1)
    overlay(frames, parts, a.start, a.out + '_overlay.jpg')
    plot(parts, m, fps, a.start, a.out + '_plot.png')
    keep = {k: v for k, v in m.items() if not k.startswith('_')}
    print(json.dumps(keep, indent=1))


if __name__ == '__main__':
    main()
