#!/usr/bin/env python3
"""measure_bands.py ROIS.json [--out bands.json]
ROIS.json: {"path/to/frame.png": [["label", x0, y0, x1, y1], ...]} in 1080x1920 pixel coords of the full-res frame (label = 'wall:...', 'floor:...', 'prop:...').
For each ROI: median-blur 5, Lab, greedy mode extraction (colours within dE<7 of a mode belong to it); bands = modes with share >= 4 %.
Reports band count, band colours (hex), their share and the L gaps between consecutive bands, plus 'gradient' = share of pixels that lie between modes (dE>7 from every band)."""
import sys, json, argparse
import numpy as np, cv2

def lab_of(img):
    l = cv2.cvtColor(img, cv2.COLOR_BGR2LAB).astype(np.float32)
    l[..., 0] *= 100 / 255; l[..., 1:] -= 128
    return l

def bands(roi, de=7.0, minshare=0.04):
    roi = cv2.medianBlur(roi, 5)
    # exclude ink (near black) pixels: they belong to outlines, not to the surface
    v = roi.max(axis=2); keep = v > 70
    lab = lab_of(roi)[keep]
    if len(lab) < 500: return None
    q = np.round(lab / 2.0).astype(np.int32)
    key, inv, cnt = np.unique(q, axis=0, return_inverse=True, return_counts=True)
    cen = key * 2.0; order = np.argsort(-cnt); used = np.zeros(len(key), bool); modes = []
    for i in order:
        if used[i]: continue
        d = np.linalg.norm(cen - cen[i], axis=1); mem = (d < de) & ~used
        used |= mem; modes.append((cnt[mem].sum() / len(lab), np.average(cen[mem], axis=0, weights=cnt[mem])))
    keepm = [m for m in modes if m[0] >= minshare]
    keepm.sort(key=lambda m: -m[1][0])
    covered = sum(m[0] for m in keepm)
    def hexc(l):
        px = np.array([[[l[0] * 255 / 100, l[1] + 128, l[2] + 128]]], np.float32).clip(0, 255).astype(np.uint8)
        b, g, r = cv2.cvtColor(px, cv2.COLOR_LAB2BGR)[0, 0]; return '#%02x%02x%02x' % (r, g, b)
    return dict(n_bands=len(keepm), bands=[dict(hex=hexc(m[1]), share=round(float(m[0]), 3), L=round(float(m[1][0]), 1)) for m in keepm],
                L_gaps=[round(float(keepm[i][1][0] - keepm[i + 1][1][0]), 1) for i in range(len(keepm) - 1)], off_band_share=round(float(1 - covered), 3), n_px=int(len(lab)))

if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('rois'); ap.add_argument('--out'); a = ap.parse_args()
    R = json.load(open(a.rois)); out = []
    for path, rs in R.items():
        img = cv2.imread(path)
        if img is None: print('missing', path); continue
        if img.shape[1] != 1080: img = cv2.resize(img, (1080, int(img.shape[0] * 1080 / img.shape[1])), interpolation=cv2.INTER_AREA)
        for lbl, x0, y0, x1, y1 in rs:
            b = bands(img[y0:y1, x0:x1])
            if b: out.append(dict(frame=path.split('/')[-1], label=lbl, roi=[x0, y0, x1, y1], **b)); print(f'{path.split("/")[-1]:28s} {lbl:28s} bands {b["n_bands"]}  gaps {b["L_gaps"]}  off-band {b["off_band_share"]}')
    kinds = {}
    for o in out: kinds.setdefault(o['label'].split(':')[0], []).append(o['n_bands'])
    for k, v in kinds.items(): print(f'  {k}: n={len(v)} bands mean {np.mean(v):.2f} min {min(v)} max {max(v)}')
    if a.out: json.dump(out, open(a.out, 'w'), indent=1)
