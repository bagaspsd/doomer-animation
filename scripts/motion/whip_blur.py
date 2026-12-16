#!/usr/bin/env python3
"""
whip_blur.py - is a fast camera move motion-blurred at FULL resolution?  Also splits translation speed from zoom speed.

    python3 whip_blur.py video.mp4 shots.json --out blur.json [--min-trans 38] [--crops DIR]

shots.json must have been written by shot_catalogue.py with --out (its *_series.npz sits next to it).
For every frame whose dominant-layer translation speed is >= --min-trans px/frame (1080-wide px; default 38 = 3.5 %W, the
"fast event" threshold of CAMERA_CURVES.md) or whose zoom speed is >= 3 %/frame, local maxima >= 8 frames apart:
  * translation speed (%W/frame) and zoom speed (%/frame) are reported separately,
  * directional blur: at 1080x1920 grey, gradients along (g_par) and across (g_perp) the motion direction;
    r = p98|g_par| / p98|g_perp| is ~1 for isotropic content and falls when edges are smeared along the motion.
    r0 = the same ratio on calm frames (|v| < 3 px/frame) of the same shot (content reference).
    The blur length L (px) is then found by blurring the calm frame with a linear box kernel along the motion
    direction (L = 0..96) until its r equals r (nearest);  shutter fraction = L / translation px per frame
    (only meaningful for translation-dominated events: zoom blur is radial and is NOT measured here).
  * 'sharp' = r / r0 >= 0.8.
Zoom-dominated events are flagged (radial blur is measured as the loss of gradient energy along the radius instead).
"""
import argparse, json, math, os, subprocess, sys
import numpy as np
import cv2

def grab(path, t):
    r = subprocess.run(['ffmpeg', '-v', 'error', '-ss', f'{t:.4f}', '-i', path, '-frames:v', '1', '-pix_fmt', 'gray', '-f', 'rawvideo', '-'], capture_output=True)
    a = np.frombuffer(r.stdout, np.uint8)
    return a.reshape(1920, 1080) if a.size == 1920 * 1080 else None

def ratio(g, ux, uy, radial=False):
    g = cv2.GaussianBlur(g, (0, 0), 0.8).astype(np.float32)
    gx = cv2.Sobel(g, cv2.CV_32F, 1, 0, ksize=3); gy = cv2.Sobel(g, cv2.CV_32F, 0, 1, ksize=3)
    if radial:
        yy, xx = np.mgrid[0:1920, 0:1080]; rx = xx - 540.0; ry = yy - 960.0; n = np.hypot(rx, ry) + 1e-6
        ux_, uy_ = rx / n, ry / n
    else:
        ux_, uy_ = ux, uy
    par = np.abs(gx * ux_ + gy * uy_); perp = np.abs(-gx * uy_ + gy * ux_)
    return float(np.percentile(par, 98) / (np.percentile(perp, 98) + 1e-6))

def line_blur(g, ux, uy, L):
    if L < 1: return g
    k = np.zeros((int(L) | 1, int(L) | 1), np.float32); c = k.shape[0] // 2
    for s_ in np.linspace(-L / 2, L / 2, int(L) * 2 + 1):
        x = int(round(c + s_ * ux)); y = int(round(c + s_ * uy))
        if 0 <= x < k.shape[1] and 0 <= y < k.shape[0]: k[y, x] += 1
    k /= k.sum()
    return cv2.filter2D(g, -1, k)

def main():
    ap = argparse.ArgumentParser(); ap.add_argument('video'); ap.add_argument('shots'); ap.add_argument('--out'); ap.add_argument('--min-trans', type=float, default=38.0); ap.add_argument('--crops')
    a = ap.parse_args()
    sj = json.load(open(a.shots)); ser = np.load(os.path.splitext(a.shots)[0] + '_series.npz')
    tx = ser['all_tx']; ty = ser['all_ty']; ls = ser['all_ls']
    sp = np.hypot(tx, ty); zs = np.abs(ls) * 100
    cand = [i for i in range(2, len(sp) - 2) if (sp[i] >= a.min_trans or zs[i] >= 3.0) and sp[i] >= sp[i - 1] and sp[i] >= sp[i + 1] * 0.999]
    sel = []
    for i in sorted(cand, key=lambda i: -(sp[i] / 10.8 + zs[i])):
        if all(abs(i - j) >= 8 for j in sel): sel.append(i)
    sel.sort(); res = []
    for i in sel:
        shot = next((s for s in sj['shots'] if s['start_frame'] <= i < s['end_frame']), None)
        if shot is None: continue
        g = grab(a.video, (i + 0.5) / 30.0)
        if g is None: continue
        u = np.array([tx[i], ty[i]]); n = np.linalg.norm(u)
        zoom_dom = (zs[i] * 11.0) > n         # 1 % zoom ~ 11 px at the image edge/corner scale
        ux, uy = (u / n) if n > 1e-6 else (1.0, 0.0)
        r = ratio(g, ux, uy, radial=bool(zoom_dom))
        # calm reference frames of the same shot
        calm = [j for j in range(shot['start_frame'] + 3, shot['end_frame'] - 3) if sp[j] < 3 and zs[j] < 0.3]
        r0 = None; L_est = None; shutter = None
        if calm:
            j = calm[len(calm) // 2]; g0 = grab(a.video, (j + 0.5) / 30.0)
            if g0 is not None:
                r0 = ratio(g0, ux, uy, radial=bool(zoom_dom))
                if not zoom_dom:
                    best = None
                    for L in [0, 4, 8, 12, 16, 24, 32, 48, 64, 96]:
                        rr = ratio(line_blur(g0, ux, uy, L), ux, uy)
                        d = abs(rr - r)
                        if best is None or d < best[0]: best = (d, L)
                    L_est = best[1]; shutter = round(L_est / max(n, 1e-6), 2)
        item = dict(frame=int(i), t=round(i / 30, 3), shot=shot['index'], trans_px_per_frame=round(float(n), 1), trans_pctW_per_frame=round(float(n) / 10.8, 2),
                    zoom_pct_per_frame=round(float(zs[i]), 2), zoom_dominated=bool(zoom_dom), r=round(r, 2), r_calm=(round(r0, 2) if r0 else None),
                    r_over_calm=(round(r / r0, 2) if r0 else None), sharp=(bool(r / r0 >= 0.8) if r0 else None), blur_len_px=L_est, shutter_fraction=shutter)
        res.append(item)
        if a.crops:
            os.makedirs(a.crops, exist_ok=True)
            cv2.imwrite(os.path.join(a.crops, f'f{i}.jpg'), g[480:1440, 0:1080])
    out = dict(events=res)
    sh = [e['shutter_fraction'] for e in res if e['shutter_fraction'] is not None]
    out['summary'] = dict(n=len(res), n_translation_dominated=sum(not e['zoom_dominated'] for e in res), n_sharp=sum(1 for e in res if e['sharp']),
                          shutter_fraction_median=(float(np.median(sh)) if sh else None), shutter_fraction_p90=(float(np.percentile(sh, 90)) if sh else None))
    print(json.dumps(out['summary']))
    if a.out: json.dump(out, open(a.out, 'w'), indent=1)

if __name__ == '__main__':
    main()
