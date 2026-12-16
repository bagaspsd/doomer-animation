#!/usr/bin/env python3
"""
shot_focus.py - depth-of-field look and rack focus per shot, in Gaussian sigma (px at 1080 wide).

    python3 shot_focus.py video.mp4 shots.json --out focus.json

Per frame (540x960 grey, subtitle band 60-80 % of the height masked):
  m_c = 98th percentile of the Sobel gradient magnitude inside the CENTRE ellipse (the subject plane proxy),
  m_r = same inside the outer RING (the other plane).
Calibration (per video): the 24 sharpest frames (by m_c, spread >= 1 s apart) are re-blurred with Gaussians
sigma_b = 0..14 px (at 540 wide) and m_c / m_r are measured again -> monotonic curves m(sigma).  Every frame's
m is mapped back to sigma = "extra Gaussian blur relative to the sharpest 4 % of frames of this video",
reported in px at 1080 wide (x2).  This is a relative measure: a region that is blurred ALL the time reads as
blurred only to the extent it is blurrier than the sharp reference.
Per shot: median sigma_c, sigma_r; DoF class = 'background blurred' if sigma_r - sigma_c >= 3 px (at 1080),
'foreground/centre blurred' if sigma_c - sigma_r >= 3, else 'deep'.
Rack-focus event = within a shot, delta = sigma_c - sigma_r changes by >= 4 px (1080) within <= 2 s while the
shot's net zoom speed is < 3 %/s... (zoom itself changes apparent sharpness): reported with start/end sigma
pairs, duration (10-90 % of the change, frames) and direction (focus to the centre / away from the centre).
"""
import argparse, json, math, subprocess, sys
import numpy as np
import cv2

W, H = 540, 960
yy, xx = np.mgrid[0:H, 0:W]
CEN = (((xx - W / 2) / (W * 0.28)) ** 2 + ((yy - H / 2) / (H * 0.28)) ** 2) < 1
RING = ~((np.abs(xx - W / 2) < W * 0.40) & (np.abs(yy - H / 2) < H * 0.40))
CAP = (yy > 0.60 * H) & (yy < 0.80 * H)
CEN &= ~CAP; RING &= ~CAP

def metric(g):
    g = cv2.GaussianBlur(g, (0, 0), 0.7).astype(np.float32)
    gx = cv2.Sobel(g, cv2.CV_32F, 1, 0, ksize=3); gy = cv2.Sobel(g, cv2.CV_32F, 0, 1, ksize=3)
    m = np.hypot(gx, gy)
    return float(np.percentile(m[CEN], 98)), float(np.percentile(m[RING], 98))

def stream(path):
    p = subprocess.Popen(['ffmpeg', '-v', 'error', '-i', path, '-vf', f'fps=30,scale={W}:{H}:flags=area', '-pix_fmt', 'gray', '-f', 'rawvideo', '-'], stdout=subprocess.PIPE)
    n = W * H
    while True:
        b = p.stdout.read(n)
        if len(b) < n: break
        yield np.frombuffer(b, np.uint8).reshape(H, W)
    p.wait()

def grab(path, t):
    r = subprocess.run(['ffmpeg', '-v', 'error', '-ss', f'{t:.3f}', '-i', path, '-frames:v', '1', '-vf', f'scale={W}:{H}:flags=area', '-pix_fmt', 'gray', '-f', 'rawvideo', '-'], capture_output=True)
    a = np.frombuffer(r.stdout, np.uint8)
    return a.reshape(H, W) if a.size == W * H else None

def calibrate(path, mc, mr, dur):
    order = np.argsort(-mc); picks = []
    for i in order:
        if all(abs(i - j) > 30 for j in picks): picks.append(int(i))
        if len(picks) >= 24: break
    sig = np.array([0, 1, 2, 3, 4, 6, 8, 11, 14], float)
    cc = np.zeros(len(sig)); cr = np.zeros(len(sig)); n = 0
    for i in picks:
        g = grab(path, i / 30.0)
        if g is None: continue
        for k, s_ in enumerate(sig):
            gb = g if s_ == 0 else cv2.GaussianBlur(g, (0, 0), s_)
            a, b = metric(gb); cc[k] += a; cr[k] += b
        n += 1
    cc /= max(n, 1); cr /= max(n, 1)
    return sig, np.maximum.accumulate(cc[::-1])[::-1], np.maximum.accumulate(cr[::-1])[::-1]

def invert(sig, curve, m):
    # curve decreasing with sigma; clip
    m = np.clip(m, curve[-1], curve[0])
    return np.interp(-m, -curve, sig)

def content_corr(a, b):
    """edge-structure correlation of two frames after removing their global translation: high = same scene content,
    so a sharpness change between them is a focus change, not a change of subject matter."""
    a = a.astype(np.float32); b = b.astype(np.float32)
    (dx, dy), _ = cv2.phaseCorrelate(a, b, cv2.createHanningWindow((90, 160), cv2.CV_32F))
    b = cv2.warpAffine(b, np.float32([[1, 0, -dx], [0, 1, -dy]]), (90, 160), borderMode=cv2.BORDER_REPLICATE)
    def em(x):
        gx = cv2.Sobel(cv2.GaussianBlur(x, (0, 0), 2.0), cv2.CV_32F, 1, 0); gy = cv2.Sobel(cv2.GaussianBlur(x, (0, 0), 2.0), cv2.CV_32F, 0, 1)
        return np.hypot(gx, gy).ravel()
    u, v = em(a), em(b); u = u - u.mean(); v = v - v.mean()
    return float((u * v).sum() / (np.linalg.norm(u) * np.linalg.norm(v) + 1e-6))

def main():
    ap = argparse.ArgumentParser(); ap.add_argument('video'); ap.add_argument('shots'); ap.add_argument('--out')
    a = ap.parse_args()
    sj = json.load(open(a.shots))
    mc, mr = [], []; small = []
    for g in stream(a.video):
        c, r = metric(g); mc.append(c); mr.append(r); small.append(cv2.resize(g, (90, 160), interpolation=cv2.INTER_AREA))
    mc = np.array(mc); mr = np.array(mr)
    sig, ccurve, rcurve = calibrate(a.video, mc, mr, len(mc) / 30)
    sc = 2 * invert(sig, ccurve, mc); sr = 2 * invert(sig, rcurve, mr)      # px at 1080 wide
    sc = np.convolve(np.pad(sc, 2, mode='edge'), np.ones(5) / 5, mode='valid'); sr = np.convolve(np.pad(sr, 2, mode='edge'), np.ones(5) / 5, mode='valid')
    res = []; racks = []
    for s in sj['shots']:
        t0, t1 = s['analysed_range_s']; f0, f1 = int(t0 * 30), min(len(sc) - 1, int(t1 * 30))
        if f1 - f0 < 6: continue
        c_ = sc[f0:f1 + 1]; r_ = sr[f0:f1 + 1]
        d = c_ - r_
        dm = float(np.median(d))
        cls = 'background blurred' if (-dm) >= 3 else 'centre blurred' if dm >= 3 else 'deep'
        item = dict(index=s['index'], sigma_centre_median=round(float(np.median(c_)), 1), sigma_ring_median=round(float(np.median(r_)), 1),
                    sigma_ring_minus_centre=round(-dm, 1), dof_class=cls)
        # rack events: sliding window of 60 frames
        i = 0; ev = []
        while i < len(d) - 5:
            w = d[i:i + 60]
            j = int(np.argmax(np.abs(w - w[0]))) if len(w) > 1 else 0
            if abs(w[j] - w[0]) >= 4 and j >= 4:
                # extend to the plateau
                k = i + j
                while k + 1 < len(d) and abs(d[k + 1] - d[i]) > abs(d[k] - d[i]): k += 1
                lo, hi = d[i], d[k]; amp = hi - lo
                t10 = next(x for x in range(i, k + 1) if abs(d[x] - lo) >= 0.1 * abs(amp)); t90 = next(x for x in range(i, k + 1) if abs(d[x] - lo) >= 0.9 * abs(amp))
                ccorr = content_corr(small[f0 + i], small[f0 + k])
                ev.append(dict(shot=s['index'], content_corr=round(ccorr, 2), t_start=round((f0 + i) / 30, 2), dur_frames_10_90=int(t90 - t10), sigma_centre=[round(float(c_[i]), 1), round(float(c_[k]), 1)],
                               sigma_ring=[round(float(r_[i]), 1), round(float(r_[k]), 1)], delta_change=round(float(amp), 1),
                               direction='focus moves to the centre' if amp < 0 else 'focus moves away from the centre'))
                i = k + 1
            else:
                i += 1
        item['rack_events'] = ev; racks += ev
        res.append(item)
    summ = dict(n_shots=len(res), background_blurred=sum(r['dof_class'] == 'background blurred' for r in res),
                centre_blurred=sum(r['dof_class'] == 'centre blurred' for r in res), deep=sum(r['dof_class'] == 'deep' for r in res),
                sigma_ring_minus_centre_blurred_bg_median=(round(float(np.median([r['sigma_ring_minus_centre'] for r in res if r['dof_class'] == 'background blurred'])), 1) if any(r['dof_class'] == 'background blurred' for r in res) else None),
                n_racks=len(racks))
    out = dict(video=a.video, series=dict(sigma_centre=[round(float(v), 1) for v in sc], sigma_ring=[round(float(v), 1) for v in sr]), calibration=dict(sigma_540=sig.tolist(), m_centre=ccurve.tolist(), m_ring=rcurve.tolist()), summary=summ, shots=res, racks=racks)
    print(json.dumps(summ))
    if a.out: json.dump(out, open(a.out, 'w'), indent=1)

if __name__ == '__main__':
    main()
