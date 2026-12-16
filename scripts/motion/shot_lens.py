#!/usr/bin/env python3
"""
shot_lens.py - estimate the focal length / vertical FOV of every shot of a video from vanishing points.

    python3 shot_lens.py video.mp4 shots.json --out lens.json [--selftest]

Method (per sampled frame, 540x960 grey, subtitle band 60-80 % of the height masked):
  1. LSD line segments, length >= 35 px.
  2. RANSAC vanishing points (J-linkage-lite): intersect random line pairs, count lines whose direction
     agrees with the direction midpoint->VP within 2 deg (length weighted); take the best VP, remove its
     inliers, repeat up to 3 times.
  3. Two FINITE, mutually orthogonal scene directions give the focal length f (principal point = frame centre):
         (v1 - c) . (v2 - c) + f^2 = 0   ->   f = sqrt(-(v1-c).(v2-c))
     accepted when 0.5 W < f < 8 H, inlier length sums >= 300 px each, VPs > 25 deg apart as seen from the camera.
  4. Per shot: median over up to 5 frames (valid frames reported); vertical FOV = 2 atan(H / 2f);
     equivalent focal length on a 36 mm (tall, portrait) x 24 mm sensor: mm = 18 / tan(FOV/2).
Classes (vertical FOV): ultra >= 95, wide 65-95, normal 40-65, tele < 40 (the engine's LENS table: 100/76/55/32).
No estimate is made when there are no two orthogonal finite VPs (flat, frontal, top-down shots): reported 'n/a'.
--selftest renders synthetic floor+wall grids with known f and reports the estimator error.
"""
import argparse, json, math, os, subprocess, sys
import numpy as np
import cv2

W, H = 540, 960

def grab(path, t):
    r = subprocess.run(['ffmpeg', '-v', 'error', '-ss', f'{t:.3f}', '-i', path, '-frames:v', '1', '-vf', f'scale={W}:{H}:flags=area',
                        '-pix_fmt', 'gray', '-f', 'rawvideo', '-'], capture_output=True)
    a = np.frombuffer(r.stdout, np.uint8)
    return a.reshape(H, W) if a.size == W * H else None

def segments(g):
    lsd = cv2.createLineSegmentDetector(cv2.LSD_REFINE_STD)
    ls = lsd.detect(g)[0]
    if ls is None: return np.zeros((0, 4))
    ls = ls.reshape(-1, 4)
    L = np.hypot(ls[:, 2] - ls[:, 0], ls[:, 3] - ls[:, 1])
    mid_y = (ls[:, 1] + ls[:, 3]) / 2
    keep = (L >= 35) & ~((mid_y > 0.60 * H) & (mid_y < 0.80 * H))
    return ls[keep]

def find_vps(ls, n_vp=3, iters=1500, tol_deg=2.0, seed=0):
    rng = np.random.default_rng(seed)
    c = np.array([W / 2, H / 2])
    p1 = ls[:, :2] - c; p2 = ls[:, 2:] - c
    h1 = np.c_[p1, np.ones(len(ls))]; h2 = np.c_[p2, np.ones(len(ls))]
    lines = np.cross(h1, h2)
    mid = (p1 + p2) / 2; d = p2 - p1
    L = np.hypot(d[:, 0], d[:, 1]); dn = d / L[:, None]
    alive = np.ones(len(ls), bool); vps = []
    tol = math.radians(tol_deg)
    for _ in range(n_vp):
        idx = np.flatnonzero(alive)
        if len(idx) < 6: break
        best = None
        for _i in range(iters):
            a, b = rng.choice(idx, 2, replace=False)
            v = np.cross(lines[a], lines[b])
            if abs(v[2]) < 1e-9: v = np.array([v[0], v[1], 1e-9])
            vp = v[:2] / v[2] if abs(v[2]) > 1e-6 else v[:2] * 1e6
            dirs = vp[None, :] - mid[idx]
            dn2 = dirs / (np.linalg.norm(dirs, axis=1, keepdims=True) + 1e-9)
            ang = np.arccos(np.clip(np.abs((dn[idx] * dn2).sum(1)), 0, 1))
            inl = ang < tol
            score = L[idx][inl].sum()
            if best is None or score > best[0]: best = (score, vp, idx[inl])
        if best is None or best[0] < 200: break
        # refine: least squares intersection of inlier lines
        A = lines[best[2]][:, :2]; bvec = -lines[best[2]][:, 2]
        wts = L[best[2]]
        try:
            vp = np.linalg.lstsq(A * wts[:, None], bvec * wts, rcond=None)[0]
        except Exception:
            vp = best[1]
        vps.append(dict(vp=vp, w=float(best[0]), n=int(len(best[2]))))
        alive[best[2]] = False
    return vps

def focal_from(vps):
    """best (f, i, j) over pairs of finite VPs; returns list of candidate f."""
    out = []
    for i in range(len(vps)):
        for j in range(i + 1, len(vps)):
            a, b = vps[i]['vp'], vps[j]['vp']
            if np.hypot(*a) > 1e5 or np.hypot(*b) > 1e5: continue
            f2 = -float(a @ b)
            if f2 <= 0: continue
            f = math.sqrt(f2)
            if not (0.5 * W < f < 8 * H): continue
            if min(vps[i]['w'], vps[j]['w']) < 300: continue
            ra = np.array([a[0], a[1], f]); rb = np.array([b[0], b[1], f])
            ang = math.degrees(math.acos(np.clip(ra @ rb / (np.linalg.norm(ra) * np.linalg.norm(rb)), -1, 1)))
            if abs(ang - 90) > 12: continue
            out.append(f)
    return out

def estimate_frame(g):
    ls = segments(g)
    if len(ls) < 12: return None
    vps = find_vps(ls)
    fs = focal_from(vps)
    if not fs: return None
    return float(np.median(fs))

def vfov(f_px, h=H):
    return 2 * math.degrees(math.atan(h / (2 * f_px)))

def mm_equiv(f_px, h=H):
    return 18.0 / math.tan(math.radians(vfov(f_px, h) / 2))

def lens_class(v):
    return 'ultra' if v >= 95 else 'wide' if v >= 65 else 'normal' if v >= 40 else 'tele'

def selftest():
    """synthetic room: floor grid + back wall grid + side wall, known f, random yaw/pitch."""
    rng = np.random.default_rng(1); errs = []
    for trial in range(30):
        f_true = rng.uniform(450, 2400)           # px at H=960
        yaw = math.radians(rng.uniform(-35, 35)); pitch = math.radians(rng.uniform(-15, 15))
        R = cv2.Rodrigues(np.array([pitch, yaw, 0.0]))[0]
        img = np.zeros((H, W), np.uint8)
        def proj(P):
            Pc = (R @ (P - np.array([0.3, 1.5, -4.0])).T).T
            z = Pc[:, 2]
            return np.c_[f_true * Pc[:, 0] / z + W / 2, f_true * Pc[:, 1] / z + H / 2], z
        segs3 = []
        for x in np.linspace(-4, 4, 17): segs3.append(((x, 0, 0), (x, 0, 14)))          # floor lines along z
        for z in np.linspace(0, 14, 15): segs3.append(((-4, 0, z), (4, 0, z)))          # floor lines along x
        for x in np.linspace(-4, 4, 9): segs3.append(((x, 0, 14), (x, 4, 14)))          # back wall verticals
        for y in np.linspace(0, 4, 6): segs3.append(((-4, y, 14), (4, y, 14)))          # back wall horizontals
        for y in np.linspace(0, 4, 6): segs3.append(((4, y, 0), (4, y, 14)))            # side wall lines
        for z in np.linspace(0, 14, 8): segs3.append(((4, 0, z), (4, 4, z)))
        for a, b in segs3:
            pa, za = proj(np.array([a], float)); pb, zb = proj(np.array([b], float))
            if za[0] < 0.3 or zb[0] < 0.3: continue
            cv2.line(img, tuple(int(v) for v in pa[0]), tuple(int(v) for v in pb[0]), 255, 2, cv2.LINE_AA)
        f = estimate_frame(img)
        if f is not None: errs.append((f_true, f, (f - f_true) / f_true))
    e = np.array([x[2] for x in errs])
    print(f'selftest: {len(errs)}/30 valid, f error median {np.median(e) * 100:+.1f} %, |err| p90 {np.percentile(np.abs(e), 90) * 100:.1f} %')
    return errs

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('video', nargs='?'); ap.add_argument('shots', nargs='?'); ap.add_argument('--out'); ap.add_argument('--selftest', action='store_true'); ap.add_argument('--moves', action='store_true')
    a = ap.parse_args()
    if a.selftest: selftest()
    if not a.video: return
    sj = json.load(open(a.shots)); res = []
    if a.moves:
        rows = []
        for sh in sj['shots']:
            for m in sh['moves']:
                if not (m['type'].startswith('push-in') or m['type'].startswith('pull-out')) or abs(m['extent_logscale']) < 0.25: continue
                def f_at(t):
                    v = [estimate_frame(g) for g in (grab(a.video, t + d) for d in (-0.07, 0.0, 0.07)) if g is not None]
                    v = [x for x in v if x]
                    return float(np.median(v)) if v else None
                f0, f1 = f_at(m['t_start'] + 0.03), f_at(m['t_end'] - 0.03)
                row = dict(shot=sh['index'], t0=m['t_start'], t1=m['t_end'], type=m['type'], ln_scale=m['extent_logscale'], f0=f0, f1=f1)
                if f0 and f1:
                    row['ln_f_ratio'] = round(math.log(f1 / f0), 3)
                    row['zoom_fraction'] = round(math.log(f1 / f0) / m['extent_logscale'], 2)     # 1 = pure zoom, 0 = pure dolly
                rows.append(row); print(row)
        if a.out: json.dump(rows, open(a.out, 'w'), indent=1)
        return
    for s in sj['shots']:
        t0, t1 = s['analysed_range_s']
        ts = [t0 + (t1 - t0) * u for u in (0.1, 0.3, 0.5, 0.7, 0.9)]
        fs = []
        for t in ts:
            g = grab(a.video, min(t, sj['info']['duration'] - 0.05))
            if g is None: continue
            f = estimate_frame(g)
            fs.append(f)
        valid = [f for f in fs if f]
        d = dict(index=s['index'], start_s=s['start_s'], end_s=s['end_s'], n_valid=len(valid), f_px_per_frame=[round(f, 0) if f else None for f in fs])
        if valid:
            f = float(np.median(valid)); fh = f * 1920 / H
            d.update(f_px_1920=round(fh, 0), vfov_deg=round(vfov(f), 1), mm_equiv_portrait=round(mm_equiv(f), 1), lens=lens_class(vfov(f)),
                     fov_first_valid=round(vfov(valid[0]), 1), fov_last_valid=round(vfov(valid[-1]), 1))
        else:
            d['lens'] = 'n/a'
        res.append(d)
        print(s['index'], d.get('vfov_deg'), d.get('mm_equiv_portrait'), d['lens'], d['n_valid'])
    if a.out: json.dump(res, open(a.out, 'w'), indent=1)

if __name__ == '__main__':
    main()
