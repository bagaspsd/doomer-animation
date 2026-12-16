#!/usr/bin/env python3
"""Calibration of the gate thresholds. Controls made from the reference sheet itself:
  GOOD (must PASS): shifts, scale, rotation, blur, jpeg, small elastic wobble  -> what a faithful trace re-render looks like
  BAD  (must FAIL): big head, peanut head, thin body, thick/thin line, face moved, sloppy warp, and the old procedural drawing.
usage: calibrate.py [--old-wojak png --old-npc png] [--out dir]   (prints a table; exit 1 if a control is on the wrong side)"""
import argparse, json, os, sys
import cv2, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import compare as C
from cmp_lib import *

REF = {'wojak': '/home/user/ws/refs9/white_wojak_sheet.png', 'npc': '/home/user/ws/refs9/gray_npc_sheet.png'}

def per_panel(im, kind, fn, figs=True, heads=True):
    out = im.copy()
    for is_fig, lst in ((True, LAYOUT[kind]['figs']), (False, LAYOUT[kind]['heads'])):
        if (is_fig and not figs) or (not is_fig and not heads): continue
        for p in lst:
            x0, y0, x1, y1 = p['window']; crop = im[y0:y1, x0:x1]
            ax, ay = (p['cx'] - x0, p['feet'] - y0) if is_fig else ((p['bbox'][0] + p['bbox'][2]) / 2 - x0, p['bbox'][1] - y0)
            out[y0:y1, x0:x1] = fn(crop, ax, ay, p, is_fig)
    return out

def affine(s=1.0, rot=0.0, dx=0.0, dy=0.0, sx=None):
    def f(crop, ax, ay, p, is_fig):
        M = cv2.getRotationMatrix2D((ax, ay), rot, s); 
        if sx: M[0, 0] *= sx / s; M[0, 1] *= sx / s
        M[0, 2] += dx; M[1, 2] += dy
        return cv2.warpAffine(crop, M, (crop.shape[1], crop.shape[0]), flags=cv2.INTER_AREA, borderValue=(255, 255, 255))
    return f

def blur(sig):
    return lambda crop, ax, ay, p, f: cv2.GaussianBlur(crop, (0, 0), sig)

def elastic(amp, seed=1, size=40):
    def f(crop, ax, ay, p, is_fig):
        rng = np.random.default_rng(seed + p['bbox'][0]); h, w = crop.shape[:2]
        dxn = cv2.resize(rng.standard_normal((h // size + 2, w // size + 2)).astype(np.float32), (w, h), interpolation=cv2.INTER_CUBIC) * amp
        dyn = cv2.resize(rng.standard_normal((h // size + 2, w // size + 2)).astype(np.float32), (w, h), interpolation=cv2.INTER_CUBIC) * amp
        X, Y = np.meshgrid(np.arange(w, dtype=np.float32), np.arange(h, dtype=np.float32))
        return cv2.remap(crop, X + dxn, Y + dyn, cv2.INTER_LINEAR, borderValue=(255, 255, 255))
    return f

def dilate_ink(px, kind):
    def f(crop, ax, ay, p, is_fig):
        k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (px, px))
        return cv2.erode(crop, k) if px > 0 else crop  # erode on a white-bg image thickens dark lines
    return f

def head_scale(sv, sh):
    """scale the head (above the neck row) by sv vertically / sh horizontally about the neck centre"""
    def f(crop, ax, ay, p, is_fig):
        if not is_fig: return crop
        g = cv2.cvtColor(crop, cv2.COLOR_BGR2GRAY); neck = int(0.27 * (p['feet'] - p['top']) + (p['top'] - p['window'][1]))
        head = crop[:neck + 1].copy(); out = crop.copy(); out[:neck - 6] = 255
        hh = cv2.resize(head, None, fx=sh, fy=sv, interpolation=cv2.INTER_LINEAR)
        ox = int(ax - ax * sh); y1 = neck + 1; y0 = y1 - hh.shape[0]
        tgt = np.full_like(out[: y1], 255); xs = int(round(ax - ax * sh))
        for yy in range(hh.shape[0]):
            ty = y0 + yy
            if ty < 0: continue
            for_row = hh[yy]; x_off = xs
            xa = max(0, x_off); xb = min(out.shape[1], x_off + for_row.shape[0])
            seg = for_row[xa - x_off: xb - x_off]; cur = out[ty, xa:xb]; out[ty, xa:xb] = np.minimum(cur, seg)
        return out
    return f

def face_shift(dy_frac):
    def f(crop, ax, ay, p, is_fig):
        bb = p['bbox']; h = bb[3] - bb[1]; w = bb[2] - bb[0]
        x0, y0, x1, y1 = p['window']
        cx, cy = int((bb[0] + bb[2]) / 2 - x0), int(bb[1] - y0 + 0.42 * h * (0.6 if is_fig else 1.0))
        mask = np.zeros(crop.shape[:2], np.uint8); cv2.ellipse(mask, (cx, cy), (int(0.28 * w), int(0.20 * h * (0.6 if is_fig else 1))), 0, 0, 360, 255, -1)
        out = crop.copy(); out[mask > 0] = 255
        M = np.float32([[1, 0, 0], [0, 1, dy_frac * h]])
        moved = cv2.warpAffine(crop, M, (crop.shape[1], crop.shape[0]), borderValue=(255, 255, 255))
        mm = cv2.warpAffine(mask, M, (crop.shape[1], crop.shape[0]))
        out[mm > 0] = np.minimum(out[mm > 0], moved[mm > 0]); return out
    return f

def jpeg(q):
    def f(crop, ax, ay, p, is_fig):
        _, b = cv2.imencode('.jpg', crop, [cv2.IMWRITE_JPEG_QUALITY, q]); return cv2.imdecode(b, 1)
    return f

GOOD = {
 'shift3_scale102': affine(1.02, 0, 3, -2), 'scale97_rot1': affine(0.97, 1.2, -2, 1), 'scale105': affine(1.05, 0, 0, 0),
 'blur08': blur(0.8), 'jpeg60': jpeg(60), 'elastic1.2': elastic(1.2), 'elastic2': elastic(2.0, 7),
}
BAD = {
 'head_x1.25': head_scale(1.25, 1.25), 'peanut_v1.3': head_scale(1.3, 0.95), 'thin_body_x0.78': affine(1.0, 0, 0, 0, sx=0.78),
 'line_x2': dilate_ink(3, 'x'), 'face_down_8pct': face_shift(0.08), 'sloppy_warp_7px': elastic(7.0, 3, 30), 'wide_body_x1.25': affine(1.0, 0, 0, 0, sx=1.25),
}

def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--old-wojak'); ap.add_argument('--old-npc'); ap.add_argument('--out', default='/tmp/calib')
    ap.add_argument('--thresholds', default=os.path.join(HERE, 'thresholds.json')); a = ap.parse_args()
    TH = json.load(open(a.thresholds)); os.makedirs(a.out, exist_ok=True)
    rows = []; wrong = 0
    for kind in ('wojak', 'npc'):
        ref = cv2.imread(REF[kind])
        ctl = [(n, f, True) for n, f in GOOD.items()] + [(n, f, False) for n, f in BAD.items()]
        for n, f, want in ctl:
            heads_only = n.startswith('head_') or n.startswith('peanut')
            im = per_panel(ref, kind, f, figs=True, heads=not heads_only)
            path = os.path.join(a.out, f'{kind}_{n}.png'); cv2.imwrite(path, im)
            s = C.run(kind, REF[kind], path, os.path.join(a.out, f'{kind}_{n}'), TH, n)
            rows.append((kind, n, want, s))
        old = a.old_wojak if kind == 'wojak' else a.old_npc
        if old: rows.append((kind, 'OLD_procedural', False, C.run(kind, REF[kind], old, os.path.join(a.out, f'{kind}_old'), TH, 'old')))
    print(f"{'kind':6} {'control':22} {'want':5} {'got':5} {'score':>6}  worst failing checks")
    for kind, n, want, s in rows:
        got = s['gate'] == 'PASS'; ok = got == want; wrong += (not ok)
        fails = sorted({c['name'] for r in s['panels'].values() for c in r['checks'] if c['hard'] and not c['ok']})
        print(f"{kind:6} {n:22} {'PASS' if want else 'FAIL':5} {s['gate']:5} {s['score']:6.1f}  {'' if ok else '<<< WRONG '}{','.join(fails)[:90]}")
    # margins: report per-check worst value among GOOD vs best among BAD
    print(f'\n{wrong} control(s) on the wrong side of the gate')
    sys.exit(1 if wrong else 0)
main()
